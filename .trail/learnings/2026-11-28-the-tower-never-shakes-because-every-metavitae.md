---
title: The tower never shakes because every piece freezes the moment it comes to rest
author: Metavitae
date: 2026-11-28
branch: main
cost: { minutes: 58, tokens: 312567 }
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
Founder (Nov 28), after rejecting 0.2.0 as "rubble": the tower is a solid Jenga-like column made of the cube (Tetris-like) pieces. There are no tongs. You touch a piece and slide it the way it comes out, and a wrong way gets stuck, zaps and adds wobble. The tower leans with wobble and finally falls with physics. Embers are hidden in the core and shine only through the hole a pulled piece leaves, seen from that side.

## Tried and ruled out
Tongs as a point on the reach plane: wire edges cross that plane at single points, so a sweep straight through the tower gave 0 zaps. The tongs are now a shaft from the tip back toward the camera, the same thing the player sees overlap. The test runs along the whole move, so fast moves can't skip a wire.
Random physics drop into a round mould (0.2.0): a pile, not a tower. Tongs on a reach plane: dropped by the founder. X-ray glass (no depth test) over 40 packed pieces: a white blur.

## Watch out
Additive blending turns orange embers white over blue glass. Embers use normal blending with depthTest off.
The headless browser here runs at ~4 fps, so building the tower takes ~45 s there. Judge speed only on the phones.

In the code: app/src/main/assets/web/game.js freeze()/wake()/afterStep(), checkZaps()/shaftBase(), spawn() ember materials.
The earlier learning about freezing pieces and tongs as a shaft describes 0.2.0, which is gone. Hiding the embers depends on the depth-only occluder copy of each piece (colorWrite off, polygonOffset) drawn before the embers.

In the code: app/src/main/assets/web/game.js buildTower(), blockersOf()/tryMove()/settle(), emberVisible(), occluderMat.
