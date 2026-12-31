// This file calculates where the real stars are, and draws them.
//
// The steps are:
//   1. For the place and time of the picture, find the direction of each star.
//   2. From the angles of the phone, find which way the camera pointed.
//   3. With both, find the pixel of each star.
//
// A direction is an arrow with three parts: [east, north, up].
// The files in the folder "vendor" are libraries made by other people:
// "Astronomy" calculates the sky, "geomagnetism" the error of the compass.

const RADIANS = Math.PI / 180;

// The star catalogue: one object for each star, the brightest first.
let catalogue = [];

async function loadStars() {
  if (catalogue.length > 0) return;
  const answer = await fetch('data/stars.csv');
  if (!answer.ok) throw new Error('The star file did not load.');
  const lines = (await answer.text()).trim().split('\n').slice(1); // no header
  catalogue = lines.map((line) => {
    const [ra, dec, mag, colour, name] = line.trim().split(',');
    return { ra: +ra, dec: +dec, mag: +mag, colour: +colour, name };
  });
}


// ---------- 1. Direction of the stars ----------

// The stars up to a magnitude limit, with the direction of each one.
function starsAt(latitude, longitude, date, limit) {
  const place = new Astronomy.Observer(latitude, longitude, 0);
  // "rot" is a 3 x 3 table that turns star map positions into directions here.
  const { rot } = Astronomy.Rotation_EQJ_HOR(Astronomy.MakeTime(date), place);
  return catalogue.filter((s) => s.mag <= limit).map((s) => {
    const map = [
      Math.cos(s.dec * RADIANS) * Math.cos(s.ra * RADIANS),
      Math.cos(s.dec * RADIANS) * Math.sin(s.ra * RADIANS),
      Math.sin(s.dec * RADIANS),
    ];
    const part = (j) => rot[0][j] * map[0] + rot[1][j] * map[1] + rot[2][j] * map[2];
    // The library gives north, west, up. We want east, north, up.
    return { ...s, arrow: [-part(1), part(0), part(2)] };
  });
}

// The planets and the moon, in the same form as the stars.
function planetsAt(latitude, longitude, date) {
  const place = new Astronomy.Observer(latitude, longitude, 0);
  return ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'].map((name) => {
    const light = Astronomy.Illumination(name, date);
    return { name, planet: true, mag: light.mag, lit: light.phase_fraction, colour: 0.8,
      arrow: bodyArrow(name, date, place) };
  });
}

function bodyArrow(name, date, place) {
  const map = Astronomy.Equator(name, date, place, true, true);
  const here = Astronomy.Horizon(date, place, map.ra, map.dec);
  const flat = Math.cos(here.altitude * RADIANS);
  return [
    flat * Math.sin(here.azimuth * RADIANS),
    flat * Math.cos(here.azimuth * RADIANS),
    Math.sin(here.altitude * RADIANS),
  ];
}


// ---------- 2. Direction of the camera ----------

// Three arrows that describe the camera: where it points ("forward"), and
// which way is "right" and "up" in the picture.
// d has the angles of the phone. turn and lift are your corrections in degrees.
function cameraArrows(d, turn, lift) {
  const ca = Math.cos(d.alpha * RADIANS), sa = Math.sin(d.alpha * RADIANS);
  const cb = Math.cos(d.beta * RADIANS), sb = Math.sin(d.beta * RADIANS);
  const cg = Math.cos(d.gamma * RADIANS), sg = Math.sin(d.gamma * RADIANS);
  // The right edge of the phone, its top edge, and the back (the camera).
  const phoneRight = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
  const phoneTop = [-sa * cb, ca * cb, sb];
  const back = [-ca * sg - sa * sb * cg, -sa * sg + ca * sb * cg, -cb * cg];

  // When you hold the phone sideways, "up" is not the top edge of the phone.
  const right = turnArrow(phoneTop, phoneRight, d.screen_angle);
  const up = turnArrow(phoneRight, phoneTop, -d.screen_angle);

  // The compass shows magnetic north. The map of the stars uses true north.
  const year = geomagnetism.model(new Date(d.time), { allowOutOfBoundsModel: true });
  const compassError = year.point([d.latitude, d.longitude]).decl;

  const total = turn + compassError;
  const [r, u, f] = [right, up, back].map((arrow) => turnRight(arrow, total));
  return { right: r, up: turnArrow(f, u, lift), forward: turnArrow(u, f, -lift) };
}

// Turn arrow b away from arrow a. (a and b make a corner of 90 degrees.)
function turnArrow(a, b, degrees) {
  const c = Math.cos(degrees * RADIANS), s = Math.sin(degrees * RADIANS);
  return b.map((_, i) => c * b[i] - s * a[i]);
}

// Turn an arrow to the right around the vertical, like a person who turns.
function turnRight([east, north, up], degrees) {
  const c = Math.cos(degrees * RADIANS), s = Math.sin(degrees * RADIANS);
  return [east * c + north * s, north * c - east * s, up];
}


// ---------- 3. Pixel of each star ----------

// How much of an arrow goes along another arrow.
function along(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// The pixel for an arrow, or null when it is behind the camera.
// zoom is the distance from the lens to the picture, in pixels.
function pixelOf(arrow, camera, zoom, width, height) {
  const depth = along(arrow, camera.forward);
  if (depth < 0.05) return null;
  return {
    x: width / 2 + (zoom * along(arrow, camera.right)) / depth,
    y: height / 2 - (zoom * along(arrow, camera.up)) / depth,
  };
}


// ---------- Draw ----------

// Make a canvas with the night sky for one picture.
// settings: turn, lift, cameraAngle (all in degrees), limit (magnitude), names (true/false)
function drawNight(width, height, d, settings) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');

  // The night is a little brighter at the bottom. It is not black, because
  // black wires must stay visible in front of it.
  const night = pen.createLinearGradient(0, 0, 0, height);
  night.addColorStop(0, '#0c1430');
  night.addColorStop(1, '#1d2a50');
  pen.fillStyle = night;
  pen.fillRect(0, 0, width, height);
  if (d.latitude === null || d.alpha === null) return canvas; // no place or no direction

  const long = Math.max(width, height);
  const zoom = long / 2 / Math.tan((settings.cameraAngle / 2) * RADIANS);
  const size = long / 1920; // stars have the same look in small and large pictures
  const camera = cameraArrows(d, settings.turn, settings.lift);
  const date = new Date(d.time);
  const sun = bodyArrow('Sun', date, new Astronomy.Observer(d.latitude, d.longitude, 0));

  const all = [
    ...starsAt(d.latitude, d.longitude, date, settings.limit),
    ...planetsAt(d.latitude, d.longitude, date),
  ];
  for (const star of all) {
    const at = pixelOf(star.arrow, camera, zoom, width, height);
    if (!at || at.x < -50 || at.x > width + 50 || at.y < -50 || at.y > height + 50) continue;
    if (star.name === 'Moon') drawMoon(pen, at, zoom, star, sun, camera);
    else drawStar(pen, at, star, size);
    if (settings.names && star.name && (star.planet || star.mag < 2.5)) {
      pen.fillStyle = 'rgba(241, 234, 217, 0.85)';
      pen.font = 22 * size + 'px system-ui, sans-serif';
      pen.fillText(star.name, at.x + 14 * size, at.y + 7 * size);
    }
  }
  return canvas;
}

// A small disc, with a glow around the bright stars.
function drawStar(pen, at, star, size) {
  const colour = starColour(star.colour);
  const radius = size * Math.max(0.9, 3.6 - 0.5 * star.mag);
  const light = Math.min(1, Math.max(0.3, 1.25 - 0.12 * star.mag));
  if (star.mag < 3) {
    const glow = pen.createRadialGradient(at.x, at.y, 0, at.x, at.y, radius * 5);
    glow.addColorStop(0, `rgba(${colour}, 0.45)`);
    glow.addColorStop(1, `rgba(${colour}, 0)`);
    pen.fillStyle = glow;
    pen.fillRect(at.x - radius * 5, at.y - radius * 5, radius * 10, radius * 10);
  }
  pen.fillStyle = `rgba(${colour}, ${light})`;
  pen.beginPath();
  pen.arc(at.x, at.y, radius, 0, 2 * Math.PI);
  pen.fill();
}

// Red, green, blue. The catalogue gives a colour number: 0 is blue-white, 1.5 is orange.
function starColour(number) {
  if (number < 0.2) return '190, 212, 255';
  if (number < 0.8) return '255, 250, 240';
  if (number < 1.3) return '255, 224, 180';
  return '255, 190, 140';
}

// The moon with its true size and phase. The bright side is towards the sun.
function drawMoon(pen, at, zoom, moon, sun, camera) {
  const radius = zoom * Math.tan(0.26 * RADIANS);
  // The part of the sun arrow that is square to the moon arrow.
  const k = along(sun, moon.arrow);
  const side = sun.map((n, i) => n - k * moon.arrow[i]);
  pen.save();
  pen.translate(at.x, at.y);
  pen.rotate(Math.atan2(-along(side, camera.up), along(side, camera.right)));
  pen.fillStyle = '#fff6e0';
  pen.beginPath();
  pen.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2); // the half towards the sun
  // The edge of the shadow is half of an ellipse.
  const width = radius * (2 * moon.lit - 1);
  pen.ellipse(0, 0, Math.abs(width), radius, 0, Math.PI / 2, -Math.PI / 2, width < 0);
  pen.fill();
  pen.restore();
}


// ---------- Put the night in the sky ----------

// picture: the pixels of the photo. sky: the result of findSky().
// closed: 1 for each pixel in an area that you closed with a tap.
// The result has the photo for objects, and the night for the sky.
function putNightInSky(picture, sky, closed, nightCanvas) {
  const { width, height } = picture;
  const night = nightCanvas.getContext('2d').getImageData(0, 0, width, height).data;
  const result = new ImageData(new Uint8ClampedArray(picture.data), width, height);
  for (let p = 0; p < width * height; p++) {
    const a = closed[p] ? 0 : sky.amount[p];
    if (a === 0) continue;
    for (let c = 0; c < 3; c++) {
      // A pixel at an edge is a mix of sky and object. Remove the day sky
      // from the mix, and add the night in its place.
      const object = picture.data[p * 4 + c] - a * sky.colour[p * 3 + c];
      const limit = (1 - a) * picture.data[p * 4 + c];
      result.data[p * 4 + c] = Math.min(limit, Math.max(0, object)) + a * night[p * 4 + c];
    }
  }
  return result;
}
