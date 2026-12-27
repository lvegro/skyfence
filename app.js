// This file says what the page DOES. It has five parts:
//   1. Start      ask for the camera, the location and the sensors
//   2. Data       keep the newest values from the phone
//   3. Angles     change the phone angles into camera tilt and direction
//   4. Picture    copy one camera image and the values of that moment
//   5. Save       write the picture and the values to files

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

  // Draw the current camera image on the canvas.
  const camera = get('camera');
  const photo = get('photo');
  photo.width = camera.videoWidth;
  photo.height = camera.videoHeight;
  photo.getContext('2d').drawImage(camera, 0, 0);

  get('saved').textContent = 'Time (UTC):       ' + photoData.time + '\n' + describe(photoData);
  get('result').hidden = false;
  get('result').scrollIntoView({ behavior: 'smooth' });
};


// ---------- 5. Save ----------

get('savePhoto').onclick = function () {
  // 0.92 is the JPEG quality, from 0 to 1.
  get('photo').toBlob(function (file) {
    download(file, fileName('.jpg'));
  }, 'image/jpeg', 0.92);
};

get('saveData').onclick = function () {
  // Two lines: the names and the values. An empty value becomes NA for R.
  const names = Object.keys(photoData).join(',');
  const values = Object.values(photoData).map((value) => value ?? 'NA').join(',');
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
