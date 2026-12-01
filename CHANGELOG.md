# Changelog

## 2.0.2

- Fix: after collapsing, the minimised pill rendered 0 px wide and could not be clicked to expand again.

## 2.0.1

- Fix: the strip could be pushed off the bottom of the screen. Since v13 the core scene navigation is a tall vertical list; the strip now only steps below a navigation bar that actually crosses its columns, and is always clamped on screen.
- HUD render errors are now logged instead of failing silently.
- `game.modules.get("darkstar-solar-line").api.debug()` reports where the strip is and what covers it (no schedule data).

## 2.0.0

- New visual design: starfield scene, textured animated Sun with limb darkening and corona, stranglet drawn as a black lensing core with a dark trail; post-impact composition with the wounded Sun as the origin of a flowing plasma stream.
- Canon timeline: launch on 2505-12-25 00:00 UTC from 23.87 ly at 0.998 c; computed milestones (launch light reaching the Sun, Oort cloud, heliopause, planetary orbits, photosphere impact). One-click load into the private schedule; optional "next milestone" countdown for the party on Exact date.
- Interface in international English; code and settings renamed. Module ID is now `darkstar-solar-line` (was `darkstar-linha-solar`).
- "Animated effects" client setting; animations also stop under prefers-reduced-motion.
- Narrow strips wrap the reading instead of truncating it.
- Errors in hooks are contained; no build-number checks (forward compatible across v14 builds).
- Published on GitHub with a manifest URL and an automated release workflow.

## 1.0.0

- First version (Portuguese UI, ID `darkstar-linha-solar`).
