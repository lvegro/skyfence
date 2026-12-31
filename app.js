// This file says what the page DOES. It has six parts:
//   1. Start      ask for the camera, the location and the sensors
//   2. Data       keep the newest values from the phone
//   3. Angles     change the phone angles into camera tilt and direction
//   4. Picture    copy one camera image and the values of that moment
//   5. Night sky  find the sky (sky.js) and put the real stars in it (stars.js)
//   6. Save       write the picture and the values to files

// Get an element of index.html by its id.
function get(id) {
  return document.getElementById(id);
}

// The newest values from the phone. "null" means "no value yet", like NA in R.
const data = {
  time: null,
  latitude: null,          // degrees
  longitude: null,         // degrees
  location_accuracy: null, // metres
  camera_tilt: null,       // degrees: 0 = horizon, 90 = straight up, -90 = straight down
  camera_direction: null,  // degrees: 0 = north, 90 = east, 180 = south, 270 = west
  alpha: null,             // the three angles that the phone gives us, in degrees
  beta: null,
  gamma: null,
  screen_angle: 0,         // 0 = phone upright, 90 or 270 = phone sideways
};

// A copy of the values at the moment of the picture.
let photoData = null;


// ---------- 1. Start ----------

// This function runs when you tap the Start button.
get('start').onclick = async function () {
  get('message').textContent = '';
  try {
    // "environment" is the rear camera. "user" is the front camera.
    // "await" means: wait here until you allow the camera.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    get('camera').srcObject = stream;
    await get('camera').play();
  } catch (error) {
    get('message').textContent = 'The camera did not start. Allow the camera for this page, then tap Start again. (' + error.name + ')';
    return;
  }

  // From now on, the phone calls these functions each time it has new values.
  navigator.geolocation.watchPosition(newLocation, locationProblem, { enableHighAccuracy: true });
  window.addEventListener('deviceorientationabsolute', newOrientation);

  // Write the values on the page 5 times per second (each 200 milliseconds).
  setInterval(showLiveData, 200);

  get('start').hidden = true;
  get('camera').hidden = false;
  get('live').hidden = false;
  get('take').hidden = false;
};


// ---------- 2. Data ----------

function newLocation(position) {
  get('message').textContent = '';
  data.latitude = position.coords.latitude;
  data.longitude = position.coords.longitude;
  data.location_accuracy = position.coords.accuracy;
}

function locationProblem(error) {
  get('message').textContent = 'No location: ' + error.message;
}

function newOrientation(event) {
  if (event.alpha === null) return; // this device has no direction sensor
  data.alpha = event.alpha;
  data.beta = event.beta;
  data.gamma = event.gamma;
  data.screen_angle = screen.orientation.angle;

  const camera = cameraAngles(event.alpha, event.beta, event.gamma);
  data.camera_tilt = camera.tilt;
  data.camera_direction = camera.direction;
}

function showLiveData() {
  get('live').textContent = describe(data);
}

// Make the text that you see on the page.
function describe(d) {
  return [
    'Latitude:         ' + number(d.latitude, 5, '°'),
    'Longitude:        ' + number(d.longitude, 5, '°'),
    'Accuracy:         ' + number(d.location_accuracy, 0, ' m'),
    'Camera tilt:      ' + number(d.camera_tilt, 1, '°'),
    'Camera direction: ' + number(d.camera_direction, 0, '°'),
  ].join('\n');
}

// Round a number for the page. number(3.14159, 1, '°') gives "3.1°".
function number(value, digits, unit) {
  if (value === null) return 'no value yet';
  return value.toFixed(digits) + unit;
}


// ---------- 3. Angles ----------

// The phone gives three angles that describe how it is turned:
//   alpha  turn around the axis that comes out of the screen
//   beta   tilt front to back: 0 when the phone is flat, 90 when it is upright
//   gamma  tilt left to right
// We want to know where the rear camera points. So we calculate an arrow that
// comes out of the back of the phone, with a part to the east, north and up.
function cameraAngles(alpha, beta, gamma) {
  const toRadians = Math.PI / 180;
  const a = alpha * toRadians;
  const b = beta * toRadians;
  const g = gamma * toRadians;

  const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  const up = -Math.cos(b) * Math.cos(g);

  return {
    tilt: Math.atan2(up, Math.hypot(east, north)) / toRadians,
    direction: (Math.atan2(east, north) / toRadians + 360) % 360,
  };
}


// ---------- 4. Picture ----------

get('take').onclick = function () {
  // Copy the values first, because they change all the time.
  data.time = new Date().toISOString(); // UTC time
  photoData = { ...data };

  // Draw the current camera image on the canvas, and keep its pixels.
  const camera = get('camera');
  const photo = get('photo');
  photo.width = camera.videoWidth;
  photo.height = camera.videoHeight;
  const pen = photo.getContext('2d', { willReadFrequently: true });
  pen.drawImage(camera, 0, 0);
  picture = pen.getImageData(0, 0, photo.width, photo.height);

  get('saved').textContent = 'Time (UTC):       ' + photoData.time + '\n' + describe(photoData);
  get('result').hidden = false;
  get('result').scrollIntoView({ behavior: 'smooth' });

  // Each picture starts with all areas open and no correction.
  closed = new Uint8Array(photo.width * photo.height);
  get('turn').value = 0;
  get('lift').value = 0;
  newSky();
};


// ---------- 5. Night sky ----------

let picture = null; // the pixels of the photo, without changes
let sky = null;     // the result of findSky()
let closed = null;  // for each pixel: 1 if you closed the area with a tap

// Find the sky again, then draw. This is necessary for a new picture or a new tolerance.
async function newSky() {
  get('skyMessage').textContent = 'The app looks for the sky…';
  await new Promise((resolve) => setTimeout(resolve, 50)); // let the page show the text
  try {
    await loadStars();
    sky = findSky(picture, Number(get('tolerance').value));
    drawResult();
  } catch (error) {
    get('skyMessage').textContent = 'The night sky did not work: ' + error.message;
  }
}

// Draw the photo with the night sky, or the photo alone.
function drawResult() {
  if (!sky) return;
  const pen = get('photo').getContext('2d');
  if (!get('showNight').checked) {
    pen.putImageData(picture, 0, 0);
    return;
  }
  const night = drawNight(picture.width, picture.height, photoData, settings());
  pen.putImageData(putNightInSky(picture, sky, closed, night), 0, 0);
  get('skyMessage').textContent = skyText();
}

// The values of the sliders. "turn" and "lift" correct the direction of the
// camera, so the stars move the opposite way in the picture.
function settings() {
  return {
    turn: Number(get('turn').value),
    lift: Number(get('lift').value),
    cameraAngle: Number(get('cameraAngle').value),
    limit: Number(get('limit').value),
    names: get('names').checked,
  };
}

function skyText() {
  if (photoData.latitude === null) return 'No stars: the phone gave no location before the picture.';
  if (photoData.alpha === null) return 'No stars: this device gives no direction.';
  return 'Tap an area of sky in the picture to close it. Tap it again to open it.';
}

// Show the value of each slider next to its name.
function showSliderValues() {
  for (const id of ['tolerance', 'turn', 'lift', 'cameraAngle', 'limit']) {
    get(id + 'Value').textContent = get(id).value;
  }
}

// "oninput" runs while you move a slider. "onchange" runs when you release it.
for (const id of ['tolerance', 'turn', 'lift', 'cameraAngle', 'limit']) {
  get(id).oninput = showSliderValues;
  get(id).onchange = id === 'tolerance' ? newSky : drawResult;
}
get('showNight').onchange = drawResult;
get('names').onchange = drawResult;
showSliderValues();

// Tap on the picture: open or close one area.
get('photo').onclick = function (event) {
  if (!sky || !get('showNight').checked) return;
  // The picture on the page is smaller than its real size in pixels.
  const scale = picture.width / get('photo').clientWidth;
  const x = Math.min(picture.width - 1, Math.floor(event.offsetX * scale));
  const y = Math.min(picture.height - 1, Math.floor(event.offsetY * scale));
  if (changeArea(sky, closed, x, y)) drawResult();
};


// ---------- 6. Save ----------

get('savePhoto').onclick = function () {
  // 0.92 is the JPEG quality, from 0 to 1.
  get('photo').toBlob(function (file) {
    download(file, fileName('.jpg'));
  }, 'image/jpeg', 0.92);
};

get('saveData').onclick = function () {
  // Two lines: the names and the values. An empty value becomes NA for R.
  // The corrections are in the file too, so that you can calculate the stars again.
  const all = {
    ...photoData,
    turn_correction: settings().turn,
    tilt_correction: settings().lift,
    camera_angle: settings().cameraAngle,
  };
  const names = Object.keys(all).join(',');
  const values = Object.values(all).map((value) => value ?? 'NA').join(',');
  download(new Blob([names + '\n' + values + '\n'], { type: 'text/csv' }), fileName('.csv'));
};

// The picture and its data get the same name, for example skyfence-2026-12-27T17-05-12.
function fileName(ending) {
  return 'skyfence-' + photoData.time.slice(0, 19).replaceAll(':', '-') + ending;
}

// Put a file in the Downloads folder of the phone.
function download(file, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
}
