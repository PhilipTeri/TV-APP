# PBTV for Fire TV / Android TV

The same PBTV screens as the browser version, wrapped in a small Android app.
Videos play in the device's own player, so MKV, HEVC and Dolby audio work and no helper is needed.

- Built automatically by GitHub (see `.github/workflows/android.yml` in the repo root).
- `pbtv.keystore` signs the app with the same key every time, so new versions install over old ones.
  It's only for installing PBTV yourself; don't reuse it for anything else.
