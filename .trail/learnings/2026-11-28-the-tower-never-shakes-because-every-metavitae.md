---
title: The tower never shakes because every piece freezes the moment it comes to rest
author: Metavitae
date: 2026-11-28
branch: main
cost: { minutes: 18, tokens: 143923 }
id: l-8e28ef40
scope: repo
status: active
src: agent
touches:
  - app/build.gradle.kts
  - app/src/main/AndroidManifest.xml
  - app/src/main/assets/LICENSES.md
  - app/src/main/assets/web/game.html
  - app/src/main/assets/web/game.js
  - app/src/main/assets/web/intro.html
  - app/src/main/assets/web/lib/RAPIER-LICENSE.txt
  - app/src/main/assets/web/lib/rapier.mjs
  - app/src/main/assets/web/pieces.html
  - app/src/main/assets/web/pieces.js
---

## Decided
Founder (Nov 28): "the whole tower doesn't shake at all". Each piece is turned into a fixed physics body as soon as it rests during the drop. Before freezing, it records which pieces it rests on. A frozen piece wakes only when a piece under it has really moved (more than 0.05). So pulling an ember lets only the pieces on top of it settle, never the whole tower.

## Tried and ruled out
Tongs as a point on the reach plane: wire edges cross that plane at single points, so a sweep straight through the tower gave 0 zaps. The tongs are now a shaft from the tip back toward the camera, the same thing the player sees overlap. The test runs along the whole move, so fast moves can't skip a wire.

## Watch out
Additive blending turns orange embers white over blue glass. Embers use normal blending with depthTest off.
The headless browser here runs at ~4 fps, so building the tower takes ~45 s there. Judge speed only on the phones.

In the code: app/src/main/assets/web/game.js freeze()/wake()/afterStep(), checkZaps()/shaftBase(), spawn() ember materials.
