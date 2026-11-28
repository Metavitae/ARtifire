# ARtifire

A Kithe NL (Nightlife) AR tower puzzle: a see-through tower of glowing wire pieces; rescue the embers inside with tongs.
Rules, decisions and state live in Drive: One_ring/03_Projects/ARtifire (formerly Pillar).

- `app/src/main/assets/web/pieces.js`: the one catalogue of piece shapes (39 + the ember), used by every 3D page.
- `app/src/main/assets/web/intro.html`: "Kithe presents ARtifire" (concept A), 3D.
- `tools/make_intro_music.py`: the opening's music from real recorded CC0 instruments (~/SoundPortrait/www/samples).
- `tools/kithe_logo_to_js.py`: Kithe's 3D logo into the web page.
- CI (GitHub Actions) builds a test APK per push as a pre-release.
