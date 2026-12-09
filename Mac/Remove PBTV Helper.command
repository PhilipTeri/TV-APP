#!/bin/bash
PLIST="$HOME/Library/LaunchAgents/com.pbtv.helper.plist"
launchctl unload "$PLIST" 2>/dev/null
rm -f "$PLIST"
echo "The PBTV Helper is stopped and won't start at login any more."
read -n 1 -s -r -p "Press any key to close."
