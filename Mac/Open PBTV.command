#!/bin/bash
# Opens PBTV in its own window (Chrome or Edge if you have them, otherwise your default browser)
HERE="$(cd "$(dirname "$0")" && pwd)"
APP=""
for d in "$HERE/../PBTV app files" "$HERE/../marquee-source" "$HERE/PBTV app files"; do [ -d "$d/app" ] && APP="$(cd "$d" && pwd)" && break; done
[ -z "$APP" ] && { echo "Can't find the PBTV app files folder next to this Mac folder."; read -n 1 -s -r; exit 1; }
F="$APP/app/index.html"
URL="file://$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$F" 2>/dev/null || echo "$F")"
if [ -d "/Applications/Google Chrome.app" ]; then open -na "Google Chrome" --args --app="$URL" --start-fullscreen
elif [ -d "/Applications/Microsoft Edge.app" ]; then open -na "Microsoft Edge" --args --app="$URL" --start-fullscreen
else open "$F"; fi
osascript -e 'tell application "Terminal" to close (every window whose name contains "Open PBTV")' >/dev/null 2>&1 &
exit 0
