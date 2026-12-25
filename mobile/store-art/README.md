# App Store screenshots

`render.sh` draws the six frames per device from `store.html` (Block week look, copy and layout in one file) and the raw
screens in `captures/`, and writes `../fastlane/screenshots/en-US`. It fails a frame whose text overflows, whose size is
wrong or that has an alpha channel. The device frame is our own drawing: no Apple bezels and no Apple logo.

## Retaking the captures

1. Build a Release simulator app with `EXPO_PUBLIC_SCREENSHOT_MODE=1` (sample data from `lib/screenshot-fixtures.ts`, no account).
2. `xcrun simctl status_bar <udid> override --time 9:41 --batteryState discharging --batteryLevel 100 --cellularBars 4 --wifiBars 3`.
   For the Lock Screen leave `--time` out: it makes the date wrong.
   An iPad's status bar also shows the date, and falls back to the real one when the minute changes.
3. One screen each, `simctl io <udid> screenshot` (Duo: `--display=1`, the outer screen): 01 the calendar, 02 Calendars > "Use this
   iPhone's calendars", 03 the Home Screen with the widgets (iPhone also `03-lock`), 04 Event types, 05 Share availability, 06 Ask TimeIQ.

The widgets show the simulator's real clock. To take them in the morning on another day, inject a small library that shifts
`gettimeofday` and `clock_gettime`: `simctl spawn <udid> launchctl setenv DYLD_INSERT_LIBRARIES …`, then restart SpringBoard and chronod.
