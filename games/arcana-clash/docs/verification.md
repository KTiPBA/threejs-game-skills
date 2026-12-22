# Verification

## What ran
| Check | Result |
| --- | --- |
| Type check and production build | pass (JS about 200 KB gzip) |
| `npm run test:sim` | 8/8 duel rules |
| Browser test with real input (keyboard on desktop, tap on mobile) | 2/2; desktop at 800x450 and mobile at 1x pixel ratio, to suit the software renderer |
| Canvas inspector, seed 42 | 10/10 states (active play, boss, clash, reward, lose on desktop and mobile) |
| Scripted full runs, title to final win, on a stepped clock | 3/3 seeds, no page errors |
| Repeated duels, return to title 4 times | geometry count steady at 143 from round 2; the run hit its time limit before round 5 |
| Single-file build in a sandboxed frame with a strict content policy | starts a duel, no external requests |
| `npm audit` | 0 vulnerabilities |

## Balance (300 simulated duels per cell, no boons)
| Rival | Random play | Average | Expert |
| --- | --- | --- | --- |
| อัคนี | 92% | 100% | 100% |
| พนาลี | 57% | 99% | 100% |
| ราตรี | 13% | 82% | 98% |

These are bots, not people. Real players are slower to read cards, so expect lower win rates.

## Render cost
Desktop is within the 300-call budget in the captured states; full runs peaked at 327 calls and about 219k triangles.
Mobile sits at 165–195 calls against a 150-call starting budget. Phones already drop half the distant islands and most small
shadow casters. The remaining excess is the two articulated mages and summoned guards, kept because they carry the
gameplay. Resolution also steps down automatically when frames run slow.

## Visual scorecard (self-assessed; no earlier version to compare)
| Category | Score | Evidence |
| --- | --- | --- |
| Art direction | 3 | card, brass and element motifs carry across arena, robes, HUD and VFX |
| Hero | 2 | distinct hat, cape and card satchel; six poses, seen mostly from behind |
| Rivals and guards | 3 | three rivals and three guards with their own silhouettes; the card is revealed before each cast |
| Cards | 3 | illustrated 3D cards showing affordability and counter hints |
| World | 3 | layered court, gate, islands and spires |
| Materials | 2 | shared cloth, brass, stone and scale set; no authored texture maps |
| Lighting | 2 | warm key, cool fill, moon, restrained bloom |
| VFX | 3 | each spell has its own shape and wind-up, impact and aftermath |
| HUD | 2 | genre-specific, fits 390 px; transitions are simple |
| Performance | 2 | counts measured; no real-GPU frame rate |

Average 2.5, lowest 2.

## Not verified
- Frame rate on a real GPU or phone: this environment renders on the CPU.
- Safari and Firefox.
- How the synthesised sound and music actually sound: only that they start without errors.

## Fixed during verification
The first frame could run with negative time and throw the camera or white out the screen. Old code failed 2 of 5 fresh
loads, fixed code 0 of 5 (`src/core/Loop.ts`).
