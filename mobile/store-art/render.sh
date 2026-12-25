#!/bin/zsh
# Render the App Store screenshots from store.html into ../fastlane/screenshots/en-US.
#   mobile/store-art/render.sh [iphone|ipad|duo]
# Needs Google Chrome, ImageMagick and mobile/node_modules (fonts). See README.md for the captures.
cd "${0:A:h}"
CHROME=("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$(mktemp -d)" --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=1 --virtual-time-budget=8000)
OUT="${0:A:h:h}/fastlane/screenshots/en-US"; fail=0
for d in ${1:-iphone ipad duo}; do for d in ${=d}; do
  # App Store Connect sizes: iPhone 6.9", iPad 13", iPhone Duo (landscape).
  case $d in iphone) p=iphone69 W=1320 H=2868;; ipad) p=ipad13 W=2064 H=2752;; duo) p=duo W=2853 H=2007;; esac
  i=0
  for name in 01-calendars 02-yours 03-widgets 04-link 05-share 06-ask; do
    (( i++ )); f="$OUT/$p-$name.png"; url="file://$PWD/store.html?d=$d&i=$i"
    state=$($CHROME --window-size=$W,$H --dump-dom "$url" 2>/dev/null | grep -o 'data-ready="[^"]*"')
    rm -f "$f"; $CHROME --window-size=$W,$H --screenshot="$f" "$url" 2>/dev/null
    magick "$f" -alpha off -strip "PNG24:$f"  # App Store Connect refuses an alpha channel
    got=$(magick identify -format '%wx%h %[channels]' "$f")
    if [[ $state == 'data-ready="ok"' && $got == "${W}x${H} srgb "* ]]; then echo "ok $p-$name $got"; else echo "FAIL $p-$name $state $got"; fail=1; fi
  done
done; done
exit $fail
