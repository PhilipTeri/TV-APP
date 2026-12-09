#!/bin/bash
# PBTV Helper for Mac: lets PBTV in the browser play MKV movies and live channels.
# Runs quietly in the background and starts by itself when you log in.
HERE="$(cd "$(dirname "$0")" && pwd)"
APP=""
for d in "$HERE/../PBTV app files" "$HERE/../marquee-source" "$HERE/PBTV app files"; do [ -d "$d/app" ] && APP="$(cd "$d" && pwd)" && break; done
[ -z "$APP" ] && { echo "Can't find the PBTV app files folder next to this Mac folder."; read -n 1 -s -r; exit 1; }
cd "$APP/helper" || exit 1
echo "Setting up the PBTV Helper..."
NODE="$(command -v node)"
[ -z "$NODE" ] && for p in /opt/homebrew/bin/node /usr/local/bin/node; do [ -x "$p" ] && NODE="$p" && break; done
if [ -z "$NODE" ]; then
  echo
  echo "Node.js isn't installed yet. Opening the download page:"
  echo "download the macOS Installer (LTS), install it, then open this file again."
  open "https://nodejs.org/en/download"
  read -n 1 -s -r -p "Press any key to close."
  exit 1
fi
NPM="$(dirname "$NODE")/npm"
echo "Downloading the video converter (about 80 MB, one time)..."
"$NPM" install --no-audit --no-fund || { echo "Download failed. Check the internet connection and try again."; read -n 1 -s -r; exit 1; }
PLIST="$HOME/Library/LaunchAgents/com.pbtv.helper.plist"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.pbtv.helper</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$PWD/pbtv-helper.js</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/tmp/pbtv-helper.log</string>
  <key>StandardErrorPath</key><string>/tmp/pbtv-helper.log</string>
</dict></plist>
PL
launchctl unload "$PLIST" 2>/dev/null
launchctl load "$PLIST"
sleep 2
if curl -s http://127.0.0.1:47800/ping | grep -q pbtv-helper; then
  echo; echo "All set. The PBTV Helper is running and will start by itself when you log in."
else
  echo; echo "The helper didn't start. Details are in /tmp/pbtv-helper.log"
fi
read -n 1 -s -r -p "Press any key to close."
