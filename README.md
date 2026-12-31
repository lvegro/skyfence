# skyfence

A small web page for Android phones. It takes a picture and records where the
phone was and where the camera pointed. Then it finds the sky in the picture and
replaces it with the real stars that are there at that moment, behind the day.

All of it runs on the phone. The page sends no picture and no data to a server.

## Files

| File | What it says |
| --- | --- |
| `index.html` | What is on the page: buttons, camera image, text |
| `style.css` | How it looks: colours, sizes, distances |
| `app.js` | What it does: camera, location, sensors, picture, sliders, save |
| `sky.js` | How it finds the sky in the picture |
| `stars.js` | How it calculates and draws the stars |
| `data/stars.csv` | 41,487 stars: position, brightness, colour, name |
| `tools/make_stars.R` | The R script that makes `stars.csv` |
| `vendor/` | Two libraries made by other people. Do not change them. |

There is nothing to install. The browser reads these files.

## What occurs when you use it

1. You tap **Start**. The browser asks for the camera and the location.
2. The phone sends new values to `newLocation()` and `newOrientation()` many
   times. These functions put the values in one object, `data`.
3. `showLiveData()` writes `data` on the page five times per second.
4. You tap **Take picture**. The page copies the camera image and `data` at that moment.
5. `findSky()` finds the sky, `drawNight()` draws the stars, and
   `putNightInSky()` puts them together.
6. You correct the result with the sliders, or tap an area of sky to close it.
7. The save buttons write a `.jpg` file and a `.csv` file to Downloads.

In R, read the data with:

```r
read.csv("skyfence-2026-12-27T17-05-12.csv")
```

## How it finds the sky

The colour of the sky changes slowly from one side of the picture to the other.
Walls and wires break this slow change. `sky.js` uses this in four steps:

1. It takes the top quarter of the picture as the first guess of the sky.
2. It fits a smooth surface to the colour there. In R this is
   `lm(red ~ poly(x, y, degree = 3))`, and the same for green and blue.
   It keeps the pixels near the surface, goes further down, and fits again.
3. It divides the picture into squares and corrects the surface in each one.
   This is for clouds and sunsets.
4. A pixel is sky if its colour is nearer to the surface than the tolerance.
   Pixels at an edge become a mix, so that wires stay smooth.

It makes errors when:

- a wall has the same colour as the sky: tap the wall to close it,
  or decrease the tolerance
- a part of the sky is very bright, for example near the sun: increase the tolerance
- the top of the picture is not sky
- it is night, because the sky and the objects are both dark

## How it finds the stars

1. `starsAt()` turns the star map for the place and time of the picture.
2. `cameraArrows()` finds where the camera pointed, from the three phone angles.
   It also corrects the difference between magnetic north and true north.
3. `pixelOf()` finds the pixel for each star.

The star positions are exact, but the compass of a phone is not. It can be wrong
by 10 degrees or more. The sliders **Turn the camera** correct this. The page also
does not know your lens. If the distance between two stars is wrong, change the
**Angle of the camera lens**.

## The values

| Name | Meaning |
| --- | --- |
| `time` | UTC time of the picture |
| `latitude`, `longitude` | Position in degrees |
| `location_accuracy` | Possible error of the position, in metres |
| `camera_tilt` | 0 is the horizon, 90 is straight up, -90 is straight down |
| `camera_direction` | 0 is north, 90 is east, 180 is south, 270 is west |
| `alpha`, `beta`, `gamma` | The angles that the phone gives, before the calculation |
| `screen_angle` | 0 when the phone is upright, 90 or 270 when it is sideways |
| `turn_correction`, `tilt_correction` | The values of the two sliders, in degrees |
| `camera_angle` | The angle of the lens across the long side of the picture |

The direction uses the compass, so it can be wrong by many degrees near metal.
`camera_direction` is relative to magnetic north. The stars use true north.
When the camera points straight up or down, the direction has no meaning.

## Small changes to try

- **Button colour:** in `style.css`, change `#ffb454`.
- **Night colour:** in `stars.js`, in `drawNight()`, change `#0c1430` (top) and
  `#1d2a50` (bottom).
- **Larger stars:** in `stars.js`, in `drawStar()`, change `3.6`.
- **Lens angle at the start:** when you know the correct angle for your phone,
  change `value="66"` in `index.html`.
- **Button text:** in `index.html`, change `Take picture`.
- **Front camera:** in `app.js`, change `'environment'` to `'user'`.
  `camera_tilt` and `camera_direction` still describe the rear camera.
- **More digits:** in `describe()`, change the `1` in `number(d.camera_tilt, 1, '°')`.
- **A new line on the page:** in `describe()`, add
  `'Beta: ' + number(d.beta, 1, '°'),` below the camera direction.

If the page does not work after a change, read the error in the browser console
(in Chrome on a computer: F12, then **Console**).

## Run it

On your computer, open a terminal in this folder and run `python -m http.server 8000`.
Then open <http://localhost:8000>. A computer has a camera, but usually no direction sensor.

On a phone, the page must have an `https://` address. The browser blocks the
camera and the sensors on other addresses.

This repository is public. Do not add pictures or `.csv` files that show where you live.

## Sources

- Stars: [HYG database](https://github.com/astronexus/HYG-Database), CC BY-SA 4.0.
  `data/stars.csv` is a part of it, under the same licence.
- [Astronomy Engine](https://github.com/cosinekitty/astronomy), MIT licence.
- [geomagnetism](https://github.com/naturalatlas/geomagnetism), Apache 2.0 licence.
