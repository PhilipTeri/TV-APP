# PBTV

A Netflix-style IPTV app. It runs in a web browser on your laptop and can be packaged as an LG webOS TV app.

- `app/` is the app itself. `app/index.html` is what the browser opens.
- `src/` is the source code. `npm run build` turns it into `app/js/app.js`.
- `helper/` is the PBTV Helper. It runs in the background on the laptop so the browser can play MKV movies and live channels.
- `npm run package:lg` makes the LG TV package (in `dist/`).
