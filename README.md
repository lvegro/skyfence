# skyfence

A small web page for Android phones. It takes a picture and records where the
phone was and where the camera pointed.

All of it runs on the phone. The page sends no picture and no data to a server.

## Files

| File | What it says |
| --- | --- |
| `index.html` | What is on the page: buttons, camera image, text |
| `style.css` | How it looks: colours, sizes, distances |
| `app.js` | What it does: camera, location, sensors, picture, save |

There is no other tool, library or installation. The browser reads these three files.

## What occurs when you use it

1. You tap **Start**. The browser asks for the camera and the location.
2. The phone sends new values to `newLocation()` and `newOrientation()` many
   times. These functions put the values in one object, `data`.
3. `showLiveData()` writes `data` on the page five times per second.
4. You tap **Take picture**. The page copies the camera image and `data` at that moment.
5. The save buttons write a `.jpg` file and a `.csv` file to Downloads.

In R, read the data with:

```r
read.csv("skyfence-2026-12-27T17-05-12.csv")
```

## The values

| Name | Meaning |
| --- | --- |
| `time` | UTC time of the picture |
| `latitude`, `longitude` | Position in degrees |
| `location_accuracy` | Possible error of the position, in metres |
| `camera_tilt` | 0 is the horizon, 90 is straight up, -90 is straight down |
| `camera_direction` | 0 is north, 90 is east, 180 is south, 270 is west |
| `alpha`, `beta`, `gamma` | The angles that the phone gives, before the calculation |

The direction uses the compass, so it can be wrong by many degrees near metal.
It is relative to magnetic north, not true north.
When the camera points straight up or down, the direction has no meaning.

## Small changes to try

- **Button colour:** in `style.css`, change `#ffb454`.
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
