// This file finds the sky in a picture.
//
// The idea: the colour of the sky changes slowly from one side of the picture
// to the other. Walls, wires and trees break this slow change. So we fit a
// smooth surface to the colour of the sky, and each pixel near that surface
// is sky. In R, the fit for the red channel would be:
//
//   lm(red ~ poly(x, y, degree = 3), subset = is_sky)
//
// The surface goes behind the wires, so the areas between wires are found too.


// ---------- The fit ----------

// The terms of the surface at one position. x and y go from -1 to 1.
// Degree 1 is a flat slope. Degree 3 can follow the colours of a sunset.
function terms(x, y, degree) {
  const t = [1, x, y];
  if (degree >= 2) t.push(x * x, x * y, y * y);
  if (degree >= 3) t.push(x * x * x, x * x * y, x * y * y, y * y * y);
  return t;
}

// Least squares, the same method as lm() in R. Each sample has x, y and
// rgb (three numbers). The result has one row of coefficients for each term,
// and one column for each colour.
function fitSurface(samples, degree) {
  const n = terms(0, 0, degree).length;
  // Each row of m holds one equation: n unknown numbers, then red, green, blue.
  const m = Array.from({ length: n }, () => new Array(n + 3).fill(0));
  for (const s of samples) {
    const t = terms(s.x, s.y, degree);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i][j] += t[i] * t[j];
      for (let c = 0; c < 3; c++) m[i][n + c] += t[i] * s.rgb[c];
    }
  }
  // A very small number on the diagonal keeps the solution stable.
  for (let i = 0; i < n; i++) m[i][i] += samples.length * 1e-6 + 1e-9;

  // Solve the equations (Gauss-Jordan).
  for (let i = 0; i < n; i++) {
    const pivot = m[i][i];
    for (let j = i; j < n + 3; j++) m[i][j] /= pivot;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = m[k][i];
      for (let j = i; j < n + 3; j++) m[k][j] -= factor * m[i][j];
    }
  }
  return m.map((row) => row.slice(n));
}

// The colour of the surface at one position.
function surfaceColour(surface, degree, x, y) {
  const t = terms(x, y, degree);
  const rgb = [0, 0, 0];
  for (let i = 0; i < t.length; i++) {
    for (let c = 0; c < 3; c++) rgb[c] += t[i] * surface[i][c];
  }
  return rgb;
}

// How different two colours are.
function colourDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}


// ---------- Find the sky ----------

// image is the picture as pixels: red, green, blue, alpha, red, green, ...
// tolerance says how far a pixel can be from the surface (0 to 255 scale).
// The result has, for each pixel, "amount" (0 = object, 1 = sky, between = edge)
// and "colour" (the colour that the sky has, or would have, at that pixel).
function findSky(image, tolerance) {
  const { width, height } = image;
  const samples = smoothSamples(image);

  // Start with the top quarter of the picture. We assume that it is mostly sky.
  let sky = samples.filter((s) => s.y < -0.5);
  if (sky.length < 50) sky = samples;
  // The most frequent colour there is the first guess of the sky.
  const middle = [0, 1, 2].map((c) => median(sky.map((s) => s.rgb[c])));
  let near = sky.filter((s) => colourDistance(s.rgb, middle) < 60);
  if (near.length >= 50) sky = near;

  // Fit, keep the samples near the surface, and fit again. The reach goes down
  // the picture step by step, so that the surface can follow the sky.
  let degree = 1;
  let surface = fitSurface(sky, degree);
  for (let step = 1; step <= 12; step++) {
    const reach = -0.5 + step * 0.15;
    near = samples.filter((s) => s.y < reach &&
      colourDistance(s.rgb, surfaceColour(surface, degree, s.x, s.y)) < tolerance);
    if (near.length < 50) break;
    degree = step < 3 ? 1 : step < 6 ? 2 : 3;
    surface = fitSurface(near, degree);
  }

  const local = localCorrection(samples, surface, degree, tolerance);
  return softEdges(classify(image, surface, degree, local, tolerance));
}

// Take one sample every few pixels, but only where the picture is smooth.
// Leaves, bricks and edges are not smooth, so they do not disturb the fit.
function smoothSamples(image) {
  const { data, width, height } = image;
  const step = Math.max(2, Math.round(Math.sqrt((width * height) / 30000)));
  const samples = [];
  for (let row = step; row < height - step; row += step) {
    for (let col = step; col < width - step; col += step) {
      const i = (row * width + col) * 4;
      const right = i + 4 * (step >> 1);
      const below = i + 4 * width * (step >> 1);
      let change = 0;
      for (let c = 0; c < 3; c++) {
        change += Math.abs(data[i + c] - data[right + c]) + Math.abs(data[i + c] - data[below + c]);
      }
      if (change > 30) continue;
      samples.push({
        x: (2 * col) / width - 1,
        y: (2 * row) / height - 1,
        rgb: [data[i], data[i + 1], data[i + 2]],
      });
    }
  }
  return samples;
}

function median(values) {
  return values.sort((a, b) => a - b)[values.length >> 1] ?? 0;
}

// The surface is too simple for clouds and sunsets. So we divide the picture
// into squares, and find how much the sky in each square differs from the
// surface. The correction goes from square to square, 1 step each time.
const GRID = 40; // number of squares from left to right, and from top to bottom

function localCorrection(samples, surface, degree, tolerance) {
  // What is left when we remove the surface: residuals() in R.
  const left = samples.map((s) => {
    const rgb = surfaceColour(surface, degree, s.x, s.y);
    return { x: s.x, y: s.y, rgb: s.rgb.map((value, c) => value - rgb[c]) };
  });
  let grid = Array.from({ length: (GRID + 1) * (GRID + 1) }, () => [0, 0, 0]);
  for (let step = 0; step < 15; step++) {
    // The mean of the sky samples near each corner of the squares.
    const sums = grid.map(() => [0, 0, 0, 0]);
    for (const s of left) {
      if (colourDistance(s.rgb, gridColour(grid, s.x, s.y)) > tolerance) continue;
      const col = Math.round(((s.x + 1) / 2) * GRID);
      const row = Math.round(((s.y + 1) / 2) * GRID);
      const sum = sums[row * (GRID + 1) + col];
      for (let c = 0; c < 3; c++) sum[c] += s.rgb[c];
      sum[3] += 1;
    }
    // Mix each corner with its neighbours, so that the correction is smooth.
    grid = grid.map((_, k) => {
      const col = k % (GRID + 1), row = (k - col) / (GRID + 1);
      const total = [0, 0, 0, 0];
      const guess = [0, 0, 0, 0];
      for (let r = Math.max(0, row - 1); r <= Math.min(GRID, row + 1); r++) {
        for (let q = Math.max(0, col - 1); q <= Math.min(GRID, col + 1); q++) {
          sums[r * (GRID + 1) + q].forEach((value, i) => { total[i] += value; });
          [...grid[r * (GRID + 1) + q], 1].forEach((value, i) => { guess[i] += value; });
        }
      }
      // Without sky samples here, use the mean correction of the neighbours.
      const best = total[3] < 3 ? guess : total;
      return best.slice(0, 3).map((value) => value / best[3]);
    });
  }
  return grid;
}

// The correction at one position, from the four corners around it.
function gridColour(grid, x, y) {
  const gx = ((x + 1) / 2) * GRID, gy = ((y + 1) / 2) * GRID;
  const col = Math.min(GRID - 1, Math.floor(gx)), row = Math.min(GRID - 1, Math.floor(gy));
  const u = gx - col, v = gy - row;
  const k = row * (GRID + 1) + col;
  const a = grid[k], b = grid[k + 1], c = grid[k + GRID + 1], d = grid[k + GRID + 2];
  return [0, 1, 2].map((i) =>
    (a[i] * (1 - u) + b[i] * u) * (1 - v) + (c[i] * (1 - u) + d[i] * u) * v);
}

// Compare each pixel with the sky colour at its position.
function classify(image, surface, degree, local, tolerance) {
  const { data, width, height } = image;
  const amount = new Float32Array(width * height);   // 0 = object, 1 = sky
  const distance = new Float32Array(width * height); // difference from the sky colour
  const colour = new Float32Array(width * height * 3);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const p = row * width + col;
      const x = (2 * col) / width - 1, y = (2 * row) / height - 1;
      const smooth = surfaceColour(surface, degree, x, y);
      const extra = gridColour(local, x, y);
      const rgb = [smooth[0] + extra[0], smooth[1] + extra[1], smooth[2] + extra[2]];
      distance[p] = Math.hypot(data[p * 4] - rgb[0], data[p * 4 + 1] - rgb[1], data[p * 4 + 2] - rgb[2]);
      amount[p] = distance[p] < tolerance ? 1 : 0;
      colour.set(rgb, p * 3);
    }
  }
  return { amount, distance, colour, width, height };
}

// A pixel at the edge of a wire shows a mix of wire and sky. We compare it with
// the pixel near it that is most different from the sky, which is the pure
// object. Half as different means half sky.
const EDGE = 3; // width of the edge in pixels

function softEdges(sky) {
  const { amount, distance, width, height } = sky;
  const hard = amount.slice();
  for (let row = EDGE; row < height - EDGE; row++) {
    for (let col = EDGE; col < width - EDGE; col++) {
      const p = row * width + col;
      if (hard[p] === 1) continue;
      let nearSky = false;
      let most = distance[p];
      for (let r = -EDGE; r <= EDGE; r++) {
        for (let c = -EDGE; c <= EDGE; c++) {
          const q = p + r * width + c;
          if (hard[q] === 1) nearSky = true;
          else if (distance[q] > most) most = distance[q];
        }
      }
      if (nearSky) amount[p] = Math.min(0.99, 1 - distance[p] / most);
    }
  }
  return sky;
}


// ---------- Open and close an area ----------

// Change one area at the position of a tap. An open area (sky) becomes closed,
// and a closed area becomes open again. The area ends at the objects around it.
function changeArea(sky, closed, x, y) {
  const { width, height, amount } = sky;
  const start = y * width + x;
  if (amount[start] < 1) return false; // you tapped an object
  const before = closed[start];
  const after = 1 - before;

  // Start with one pixel. Add its neighbours, then their neighbours, and so on.
  const list = [start];
  closed[start] = after;
  while (list.length > 0) {
    const p = list.pop();
    const col = p % width;
    const row = (p - col) / width;
    for (let r = Math.max(0, row - EDGE); r <= Math.min(height - 1, row + EDGE); r++) {
      for (let c = Math.max(0, col - EDGE); c <= Math.min(width - 1, col + EDGE); c++) {
        const q = r * width + c;
        if (closed[q] !== before) continue;
        const touches = Math.abs(r - row) + Math.abs(c - col) === 1;
        if (amount[q] === 1 && touches) {
          closed[q] = after;
          list.push(q);
        } else if (amount[q] < 1) {
          closed[q] = after; // the soft edge belongs to the area
        }
      }
    }
  }
  return true;
}
