#!/bin/bash
# Opens PBTV in a normal browser tab (Chrome or Edge if you have them, otherwise your default browser)
HERE="$(cd "$(dirname "$0")" && pwd)"
APP=""
for d in "$HERE/../PBTV-source" "$HERE/../PBTV app files" "$HERE/PBTV-source"; do [ -d "$d/app" ] && APP="$(cd "$d" && pwd)" && break; done
[ -z "$APP" ] && { echo "Can't find the PBTV-source folder next to this Mac folder."; read -n 1 -s -r; exit 1; }
F="$APP/app/index.html"
URL="file://$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$F" 2>/dev/null || echo "$F")"
if [ -d "/Applications/Google Chrome.app" ]; then open -a "Google Chrome" "$URL"
elif [ -d "/Applications/Microsoft Edge.app" ]; then open -a "Microsoft Edge" "$URL"
else open "$F"; fi
osascript -e 'tell application "Terminal" to close (every window whose name contains "Open PBTV")' >/dev/null 2>&1 &
exit 0
