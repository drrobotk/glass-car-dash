# Glass Car Dash 2 for Even G2

Speed, speed limit, camera warnings, trips and a car finder on your glasses. **No Termux, no ADB, no computer, no server.**

![Simulator: camera ahead](docs/img/camera.png)

| Page (swipe) | Shows | Tap |
|---|---|---|
| Drive | speed dial, limit sign, road name, heading; flashes when you are over | minimal view |
| Trip | distance, time, average, top speed, time over the limit, harsh braking, a 0-100 score | |
| Car | arrow and distance back to where you parked | save a spot, if none is saved |
| Media (optional) | current track | play / pause; hold for next |

- A camera ahead takes over any page with its distance. Cameras behind you are ignored.
- A trip starts when you move and ends after five minutes still; the parking spot is saved by itself.
- The menu (tap, then hold) has End trip, Park here, page shortcuts and a **demo drive** that needs no GPS.
- Dashboard widget: last trip, score and where you parked, as last saved by the app.
- mph or km/h, warning tolerance, camera distance and break reminder are set on the phone.

## Where the data comes from

Your phone's GPS through the Even app, and OpenStreetMap through public Overpass servers. Your position is sent to them to find the road, limit and cameras; no account or key. Trips and the parked spot stay on the phone.

**Limits and cameras can be missing or wrong. The road signs decide.** A limit marked `est.` is the UK default for that kind of road, not a mapped value. Outside the UK only mapped limits are shown. Set it up before you drive.

## Optional music controls

The glasses SDK cannot control media, so `companion/` is a small Android app (about 17 KB) that replaces the old Termux and ADB backend. It listens on `127.0.0.1` only, needs a random pairing key, and can do three things: play/pause, next, previous. Track names need Android's notification access; no notification is read.

1. Install `car-dash-media.apk` from the release.
2. Open it: copy the key, allow notification access, press Start.
3. Paste the key into Car Dash on the phone.

## Build and test

```
npm ci
npm test                 # road matching, limits, cameras, trips, behaviour
npm run test:headless    # the release build end to end in Chromium with a stand-in glasses bridge
python3 tests/sim_walk.py  # Even's simulator, demo drive (after npm run build)
npm run pack             # glass-car-dash.ehpk
```

## What is unproven

Tested in Chromium and Even's simulator, not yet on physical glasses or a real drive. Unknown: GPS behaviour with the phone locked or the Even app in the background, image speed over Bluetooth, gestures on the temple and ring, the real dashboard widget, and whether the Even app allows the music app's `http://127.0.0.1` address.

MIT licence. Road data © OpenStreetMap contributors (ODbL).
