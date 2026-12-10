# Changelog

## 3.6.0

- **Red Horizon and Free the Freeman in the Darkstar terminal look**, the same as the Contact Index and Astrogation: condensed type with mono labels (IBM Plex, bundled), a deep-space panel, thin lines, ice accents and corner brackets. The tabs are a segmented switch; the integrity panel reads like a dossier header; field reports run in a thin mono strip; indicators and consequences are cards like the Contact Index's; effects not yet worked out are redacted with the Contact Index's padlock bars. Data, rules and secrets are unchanged.

## 3.5.1

- **The strip doesn't name the stranglet before an exact date.** Its screen-reader description says "Unknown incoming object" with no forecast or a forecast window, and "Stranglet" from the exact date on. The animation setting's hint no longer names it either.

## 3.5.0

- **Field kit: Astrogation.** With the Darkstar System Map active, the ☰ menu opens Astrogation, the 3D map of the Solar System. The map's threat layer reads only the forecast you have published to the party; your private schedule never leaves this module.

## 3.4.1

- Field kit: items keep their layout (icon on the left, name and description left-aligned, even height) instead of picking up Foundry's centred button style.

## 3.4.0

- **Field kit**: the Crisis and Freeman buttons on the strip become one ☰ menu with every tool the party can open, under operation names: Cutout Ledger (Contact Index), Red Horizon (Crisis dashboard), Photon Clock (light-delay calculator), Quartermaster Drop (equipment retrieval), Free the Freeman and Overwatch Link (tactical net). The Campaign Setting tools appear only when that module is active.
- The strip's starfield no longer slides right and leaves a black gap at the left edge (two stylesheet animations shared a name; the Sun's corona pulse is restored for the same reason).
- The approach label now reads "Perihelion watch" instead of repeating "Solar approach".

## 3.3.0

- Crisis window: a header button opens the Contact Index of the Darkstar Campaign Setting (1.3.0 or later), shown only when that module is active.

## 3.2.1

- Importing a content pack now starts every metric at the pack's opening values (previously, values edited earlier were kept). Reveals are kept.
- New **Reset to the pack's starting values** button in the Crisis tab.

## 3.2.0

- Crisis window split into two tabs: **Dashboard** (integrity, metrics, field reports) and **Consequences**.
- Consequences now show their title and an always-visible explanation; only their **effects** stay [Unknown] until revealed. Packs accept an optional `description` per consequence.
- **Breaking point:** collective integrity (mean band-relative health of the metrics) is marked against a breaking-point threshold on the ring (`crisis.breakingPoint` in the pack, default 35%). Status headline follows integrity: Operating normally / Holding / Strained / Critical / Breaking point reached.

## 3.1.0

- **Crisis** and **Free the Freeman** are now two separate windows with their own strip buttons (no more "DSC Board" with tabs).
- Crisis shows what the characters perceive: visible as soon as the content pack is imported, with every indicator at "Operating normally", and it follows the GM's metric values live. Only consequence mechanics stay [Unknown] until revealed. Publish buttons removed.
- Redesigned dashboards. Crisis: integrity ring, status headline, gauge needles, countdown digits, pip matrices, sparklines, field-report ticker, threat tiles with level pips and redacted mechanics. Free the Freeman: animated containment core with key nodes, progress meters, a breadcrumb trail, and a blurred decoy behind the locked teaser.
- History records changes only; "Dormant" renamed "Not occurring".

## 3.0.0

- New **DSC Board** for players, opened from the strip's DSC button, replacing the old DSC detail panel.
  - **Crisis:** metric cards (value, band, trend, history), consequences grouped by game system with their state, rules shown only when the GM reveals them ([Unknown] otherwise), and field reports.
  - **Free the Freeman:** a locked teaser, then keys and breadcrumbs revealed one by one.
- GM console now has tabs: Solar Line, Crisis, Free the Freeman. It adds content pack import and removal, exact metric controls with live bands and consequence states, per-item reveal toggles, a pending-changes summary and separate publish buttons.
- Campaign content lives in a private content pack (JSON) imported by the GM; it is not part of the public module.
- Removed the qualitative DSC dimensions (coordination / capacity / legitimacy); field reports are kept.

## 2.2.1

- Fix: a Gregorian calendar in Simple Calendar Reborn was reported as "not Gregorian (no Gregorian leap day)", so the canon timeline was not placed and Forecast showed "Required" errors. Simple Calendar clamps the day with the leap state of the world's current year (e.g. 2026) before switching to the requested year, turning 29 Feb 2508 into 28 Feb. Leap days are now converted as "previous day + 1 day" and confirmed by round trip.
- When the canon cannot be placed, the publish preview says so instead of listing missing fields.

## 2.2.0

- Fix: the Sun never visibly animated while the calendar clock was running. Every world-time tick rebuilt the strip and restarted all animations; the strip is now patched in place, so animations keep running.
- Livelier motion: faster surface rotation, a "boiling" granulation layer, stronger corona pulse.
- "Animated effects" is now Automatic (follow system reduce-motion) / Always / Off.
- Console: the hard-coded canon dates replace the date fields (shown read-only in the world calendar); forecast window fixed to 1 Jan 2529 – 31 Dec 2530; canon details collapsed; the window is capped to the screen height and scrolls.

## 2.1.0

- Canon timeline is now built in and on by default: launch 2505-12-25 04:12 UTC, impact 2529-12-25 19:33 UTC (8,766 days), ejection 2530-01-11 18:00 UTC, forecast window covering 2529–2530; distance 23.96 ly (≈0.99826 c).
- Computed crossings (outer/inner Oort cloud, heliopause, Kuiper belt, Neptune, Jupiter, Earth, Mercury) and the launch-light detection moment.
- Exact date with milestones: logarithmic distance-to-Sun bar with labelled milestone ticks (passed faded, next highlighted), current distance in the detail.
- "Use the canon timeline" switch in the console; manual dates are kept separately. Non-Gregorian calendars anchor the canon on a launch date you choose.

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
