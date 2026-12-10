# Darkstar: Solar Line

A Foundry VTT v14 module (`darkstar-solar-line`) that puts an observatory strip at the top centre of the usable map area:

- **before impact:** how long until the stranglet reaches the Sun, according to what the party knows;
- **after impact:** how much of the Sun's structure remains before the planets are ejected (a fictional premise, modelled linearly);
- **Crisis** and **Free the Freeman:** two player dashboards, opened from the field-kit menu on the strip (as Red Horizon and Free the Freeman). Crisis shows what the characters perceive of the Darkstar Collective's state (gauges, countdowns, live metrics, consequences); Free the Freeman tracks keys and breadcrumbs. Content comes from a private content pack the GM imports.

Knowledge is shared by the whole party. The GM has a separate private view. The two audience selectors are independent.

![Compositions](docs/preview.png)

---

## Field kit

The ☰ button on the strip opens the **field kit**, every tool the party can open, under its operation name: **Cutout Ledger** (Contact Index), **Astrogation** (the 3D System Map), **Red Horizon** (Crisis dashboard), **Photon Clock** (light-delay calculator), **Quartermaster Drop** (equipment retrieval), **Free the Freeman** and **Overwatch Link** (tactical net). Cutout Ledger, Photon Clock, Quartermaster Drop and Overwatch Link come from the Darkstar Campaign Setting and appear only when that module is active; Astrogation comes from the Darkstar System Map and appears only when that module is active (its threat layer shows only the forecast published to the party); Red Horizon and Free the Freeman appear once the content pack is imported.

## 1. Installation

In Foundry: **Add-on Modules › Install Module › Manifest URL**:

```
https://github.com/dvalton/darkstar-solar-line/releases/latest/download/module.json
```

Enable **Darkstar: Solar Line** in a **test world first**.

Requirements: Foundry VTT 14 (any v14 build; see §7). It does not depend on the game system, character sheets, selected tokens, zoom or combat. Simple Calendar Reborn is optional.

> **Upgrading from 1.0.0:** the module ID changed from `darkstar-linha-solar` to `darkstar-solar-line`. Disable and delete the old module. Settings and the private schedule from 1.0.0 are not migrated.

## 2. Usage: the two selectors

Open the console with the ⚙ button on the strip (GM only), from *Configure Settings › Darkstar: Solar Line › Open Solar Line console*, or with a key you bind in *Configure Controls*.

| Panel | What it does | Who is affected |
|---|---|---|
| **GM only** (dashed violet) — **GM view** | Changes your own HUD immediately. Stored in this browser. | Only you. Nothing is sent. |
| **Publish to party** (solid amber) — **Party view** | Choosing a state only prepares a **draft** and shows an **exact preview** (the same HTML the players will get). | Nobody, until you click **Apply to party**. |

- **Apply to party** is the only command that publishes. **Cancel draft** discards the choice.
- Any combination is allowed, e.g. GM on *Impact occurred* while the party is on *Forecast*, and the reverse.
- Nothing changes on its own: not the GM mode, not edited private dates, not the passage of time, not the ejection threshold.
- Your HUD shows a `GM view · party sees: <state>` badge so the two views are never confused.

### The four states

| State | The party reads | Required to publish |
|---|---|---|
| No forecast | Label "Perihelion watch", reading "Solar approach · no arrival forecast". Directional flow only: no scale, position, percentage, date, window or countdown. | nothing |
| Forecast | "Estimated arrival · between X and Y days"; then "Inside the forecast window" and "Window closed · unconfirmed". | window start and end (approach reference optional) |
| Exact date | "Impact in …" with the date, a countdown and, if a reference is disclosed, the stranglet's position. At zero: "Deadline reached · awaiting confirmation". Optional "Next: <milestone> in …". | impact instant |
| Impact occurred | "Solar structure state": "Remaining structure: X% · ejection in Y"; at 0%: "Ejection threshold reached". | impact + ejection (instant or duration); **the current instant must be ≥ impact** |

Missing or inconsistent fields are listed in the preview and block publication. Exploring *Impact occurred* in your own HUD before the date is allowed (badge "Preview · impact not yet reached"); publishing it is not. If the clock is rewound after publication, the party sees 100% with "before the configured impact", with no negative countdown and no phase change.

In *Forecast*, the detail panel (click or Enter on the strip) distinguishes "Forecast revised" from "time has passed, the forecast has not changed".

### Visibility

*HUD visible to the party in this world* and *Hide in this scene* hide the strip from players without creating a fifth state. On first activation the party sees nothing until the first publication.

### Crisis and Free the Freeman

The campaign content (metric names, bands, consequence texts, keys and breadcrumbs) is **not** shipped with the module. The GM imports a private **content pack** (`.json`, format `darkstar-solar-line/content-pack`) in the console's **Crisis** tab; it is stored only in the GM's private storage.

**Crisis** is what the characters perceive of the Collective, so it follows the GM live. As soon as a pack is imported the dashboard is visible to everyone, with every indicator at *Operating normally*.
- The GM sets each metric to an exact value; its band and the state of every consequence (Not occurring / In effect / Escalated / Severe) follow automatically from the pack's thresholds.
- The dashboard shows a collective-integrity ring, gauges for percentages, countdown digits for days, pip matrices for counts, sparklines with trends and a field-report ticker.
- The window has two tabs: **Dashboard** and **Consequences**. Each consequence always shows its title and explanation; only its **effects** appear as a redacted **[Unknown]** until the GM ticks **Reveal mechanics**.
- **Collective integrity** (the mean of each metric's health measured against its own bands) is shown on a ring with a **breaking point** marker (`crisis.breakingPoint` in the pack, default 35%): below it, the Collective can no longer hold together as an institution.

**Free the Freeman** also applies changes immediately. While locked, players see the panel blurred behind *"You have heard this before somewhere..."*. The blurred background is a decoy built in the browser, never real data. Once unlocked, keys orbit the containment core and breadcrumbs form a trail; unrevealed items are sent only as an id and shown as **[Unknown]**.

## 3. Canon timeline (built in)

The campaign's canon dates are hard-coded in `scripts/core/canon.mjs`. The console lists them in your world's calendar; there are no date fields to fill in.

| Source | Fact |
|---|---|
| Canon | Launch on 25 December 2505, about 24 light-years away, at about the speed of light → about 24 years (24 × 365 + 6 leap days = **8,766 days**). Impact on **25 December 2529**. |
| Earlier conversation (not in the files) | The Sun is destroyed two to three weeks after impact → 8–15 January 2530. |
| Table choice (not canon) | Forecast window: 1 January 2529 to 31 December 2530. |
| Invented to make the maths exact | Launch at 04:12 UTC, impact at 19:33 UTC, distance 23.96 ly, ejection at 2530-01-11 18:00 UTC. The speed follows from these: 0.99826 c (γ ≈ 16.96). The stranglet itself experiences about 1.4 years. |

Computed events (Sun's frame, radial path, UTC):

| Event | Radius | When | Relative to impact |
|---|---|---|---|
| Launch | 23.96 ly | 2505-12-25 04:12:00 | −8,766 d 15 h 21 min |
| Crosses the outer Oort cloud | 100,000 AU | 2528-05-26 06:09:11 | −578.6 d |
| **Launch light reaches the Sun** (earliest possible detection) | — | 2529-12-10 13:33:36 | −15.2 d |
| Crosses the inner Oort cloud | 2,000 AU | 2529-12-14 05:50:34 | −11.6 d |
| **Heliopause · enters the Solar System** | 120 AU | 2529-12-25 02:53:17 | −16 h 40 min |
| Kuiper belt edge | 50 AU | 2529-12-25 12:36:29 | −6 h 57 min |
| Neptune's orbit | 30.07 AU | 2529-12-25 15:22:31 | −4 h 10 min |
| Jupiter's orbit | 5.2044 AU | 2529-12-25 18:49:41 | −43 min |
| Earth's orbit | 1 AU | 2529-12-25 19:24:42 | −8 min 18 s |
| Mercury's orbit | 0.387 AU | 2529-12-25 19:29:49 | −3 min 11 s |
| **Photosphere · impact** | 1 R☉ | **2529-12-25 19:33:00** | 0 |
| **Ejection threshold** | — | **2530-01-11 18:00:00** | +16 d 22 h 27 min |

The stranglet arrives only about 15 days after the light of its own launch. That is the longest warning the inner system could ever have had.

**On the bars:**

- ***Exact date* with milestones shown** (default with the canon): the approach bar switches to a **logarithmic distance-to-Sun scale**. Oort, Inner Oort, Heliopause, Kuiper, Neptune, Jupiter, Earth and Mercury are marked as ticks; passed ones fade and the next one is highlighted. The readout adds "Next: Heliopause · enters the Solar System in 3 h 20 min", and the detail panel gives the current distance. On a time-linear bar, every milestone from the inner Oort cloud inward would sit on the Sun's edge, so this bar uses distance instead. The "% of the path" in the detail stays time-linear.
- ***Forecast***: the window band covers 1 Jan 2529 – 31 Dec 2530. The forecast reveals no exact date, so no milestones are drawn on it.
- ***Impact occurred***: the structure bar runs from the canon impact to the canon ejection.

**Calendar:** the module first **proves** your calendar is Gregorian, by round trips of month lengths, leap days and the full launch-to-ejection span. Then every canon date converts exactly. If it is not Gregorian (a setting calendar, say), the console asks for the world date that stands for the launch, and every event is placed from it in elapsed seconds.

Canon dates are never published automatically: you still choose what the party sees and click **Apply to party**.

## 4. Calendar configuration

The module **consumes** the calendar. It never writes to the clock, never uses real time, and never sums deltas. It reads `game.time.worldTime` on load and on every `updateWorldTime`.

*Module Settings › Calendar provider*:

- **Automatic (default):** if **Simple Calendar Reborn** (`foundryvtt-simple-calendar-reborn`) is active, the module measures `SimpleCalendar.api.timestamp() === game.time.worldTime` and checks a date round trip. Only when both pass does it read and format dates through Reborn. The **original Simple Calendar** is recognised the same way, flagged as not certified for v14. Otherwise the native clock is used.
- **Foundry native clock:** `game.time.calendar` (v14 CalendarData), with a confirmed round trip.
- **World hours:** durations in 3,600 s hours, with no invented days. This is also the automatic fallback when the native calendar has no months or fails the round trip.

The top of the console shows the active provider, the sync state and any diagnostic. If Simple Calendar is out of sync, the module **does not combine the two time bases**: it uses the native clock and explains the fix (*Simple Calendar › Configuration › General Settings › Game World Time Integration = Self or Mixed*).

## 5. Secrecy and storage

| Compartment | Where | Who receives it |
|---|---|---|
| Public projection (minimal copy per state) | world setting `public` | everyone |
| Published field reports | world setting `dscPublic` | everyone |
| Crisis dashboard (perceived state) | world setting `crisisPublic` | everyone |
| Free the Freeman (locked teaser or revealed items) | world setting `freemanPublic` | everyone |
| Private schedule, content pack, exact metrics, reveal flags | GM's `user`-scope setting `privateUser` **or** `client` setting `privateBrowser` | see below |
| GM mode, collapsed, offset, animated effects | `client` settings | the local browser only |
| Publication draft | console memory | nobody (gone on cancel or reload) |

- The projection is built from an **allow-list**. *Forecast* carries only `start`, `end` and, if disclosable, `origin`. *Exact date* carries `impact`, `origin` if disclosable, and the milestones flag. *Impact occurred* carries `impact` and `ejection`. Nothing else ever leaves the GM.
- World settings reach every client even with `config: false`, so nothing private is stored there.
- **Foundry does not document `user`-scope settings as private.** Confirm the isolation with a real player account (procedure 6.F). If the audit finds the marker, set *Where to store the private schedule* to **This browser only**; the module migrates the data.
- Nothing private is written to chat, notifications, global hooks, the console, HTML attributes, accessible text or tooltips. What was already published cannot be "unpublished" from players' memory.

## 6. Table validation procedure (GM + player)

Use a **test world**, one browser for the GM and **another browser or profile** for a **real player account**. Two tabs of the same browser share `localStorage` and would invalidate test F in "browser" mode.

- **A. First activation.** Players see no strip. The GM sees `GM view · nothing published`.
- **B. Forecast window (native clock, 24 h days).** Set the world to day 108 and save a window of day 126 to day 132. Publish *Forecast*: the player reads "between 18 and 24 days". Advance 5 days: "between 13 and 19 days" (not 8–14). Reload the player and go back 5 days: "between 18 and 24 days".
- **C. Same with Simple Calendar Reborn** set to *Self* or *Mixed*. The console must show `Sync: verified…`. Then set integration to *None*: the console must show "DIVERGED" and fall back to native. Disable Reborn: the native clock keeps working.
- **D. Four private modes.** With the party on *Forecast*, cycle the four GM view modes. The player's strip, detail and notifications do not change. On the player, `game.settings.get("darkstar-solar-line","public")` shows only `start` and `end`.
- **E. Post-impact.** Impact on day 130, ejection on day 150. Publish *Impact occurred* on day 130: 100%. Day 140: 50%. Day 150: "Ejection threshold reached", with no scene, chat or movement. With the party on *Exact date* and only the GM on *Impact occurred*, the player's `public` setting must not contain `ejection`.
- **F. Secrecy audit (mandatory).** Save the schedule and copy the command from *Secrecy audit*. On the **player** browser (F12), run `game.modules.get("darkstar-solar-line").api.audit("DSL-…")`. The result must be `found: false`. Repeat after reloading the player and after editing the schedule while the player is connected.
- **G. Canon.**
  - On a Gregorian world calendar the console must say "verified as Gregorian" and show the impact at 25 December 2529, 19:33.
  - On a non-Gregorian calendar it must ask for the launch date.
  - Set the world 20 h before impact and publish *Exact date*: the player must read "Next: Heliopause · enters the Solar System in 3 h 20 min" on the log distance bar.
- **H. Edge cases.** Check:
  - window closed;
  - *Exact date* past its deadline;
  - paused game (nothing moves);
  - jumping past the ejection;
  - rewinding before the impact with *Impact occurred* published;
  - invalid dates;
  - *Exact date* with no reference (no stranglet, no %).
- **I. Interface.**
  - Small screen with sidebar, scene navigation and combat open: the strip stays centred and below navigation.
  - Click and drag right next to the strip: the map responds.
  - Change scenes repeatedly: never two strips.
  - Check light and dark maps, Tab/Enter/Esc, ▴ collapse, *Strip vertical offset* and *Animated effects*.
  - With the calendar clock running, the Sun surface must keep turning and the corona pulsing.
- **J. Late login.** Close the GM browser, advance time, and log in as a player: the last publication shows, recomputed for now, with no replayed effects.
- **K. Crisis / Freeman.** Import the pack: Red Horizon (Crisis) appears in the field-kit menu for players with all indicators normal. Change a metric: the player's dashboard updates; an unrevealed consequence shows [Unknown]. Freeman locked shows the blurred panel and the teaser; unlocked shows revealed items and [Unknown] placeholders.

## 7. Foundry builds (14.370 → 14.371)

The manifest declares `minimum: "14"` and no `maximum`, so any later v14 build installs and loads it. The code never reads the build number and uses only public v14 entry points:

- `game.time.worldTime` and `game.time.calendar`;
- the `updateWorldTime` hook;
- `game.settings` (world/user/client), `game.keybindings` and ApplicationV2.

ApplicationV2 is feature-detected: if it ever changed shape, the console menu would disappear and the HUD would keep working. Errors inside hooks are caught and logged, so the module cannot break the table. The automated `boot` test loads the module under both 14.370 and 14.371 doubles. Build 14.371 has not been released at the time of writing, so it could not be tested for real.

`compatibility.verified` is intentionally unset until the module is validated at the table (§6). Foundry does not block installation without it.

## 8. Development

```
npm install      # jsdom for the DOM tests
npm test         # node --test tests/*.test.mjs
npm run package  # dist/darkstar-solar-line.zip + dist/module.json
npm run textures # regenerates assets/*.webp (Python 3 + numpy + Pillow)
```

Pushing a tag `vX.Y.Z` that matches `module.json` runs the tests and publishes a GitHub release with `module.json` and `darkstar-solar-line.zip`. Those are the files the manifest URL above points to.

All textures are generated procedurally by `tools/generate-textures.py`; there are no remote or third-party assets.

## 9. Status

| | |
|---|---|
| **Implemented** | Everything above. |
| **Tested automatically** | 78 `node --test` tests: maths, the 16 audience combinations, calendar scenarios (native, Reborn API double, 30 h days, Gregorian proof, desync, fallbacks), canon physics, the HUD and console in jsdom, boot under 14.370/14.371 doubles, and static checks (no real-time clock, no clock writes, no chat or notifications, CSS isolation, animation kill-switches). Visual review and click-through near the strip were checked in headless Chrome on a page that **imitates** Foundry's layout. |
| **Tested in real Foundry** | **Nothing yet.** No licensed Foundry instance or real Simple Calendar Reborn was available while building this. |
| **Pending at the table** | All of §6, especially the user-scope secrecy audit (F), real Reborn (C), layout under the real v14 CSS (I), and coexistence with your other active modules. |

### Animation

The Sun's surface turns and boils, the corona pulses, the plasma stream flows and the stranglet's lensing ring flickers. All of it is compositor-only CSS, with no timers. *Module Settings › Animated effects*:
- **Automatic** (default): follows your system's reduce-motion preference. On Windows, *Settings › Accessibility › Visual effects › Animation effects* off counts as "reduce motion", and the strip stays still.
- **Always:** animates regardless.
- **Off:** never animates.

### Known limitations

- Simple Calendar (Reborn 2.6.x and the original) checks leap days against the world's *current* year when converting a date. The module works around it: a leap day is converted as the previous day plus one day, then confirmed by round trip.

- The `user` scope is not documented as secret; audit F is the proof. The fallback ("This browser only") ties the schedule to one browser.
- The GM view mode is per browser.
- With more than one GM, each GM account has its own private schedule.
- With Simple Calendar, months come from `getAllMonths()`. Leap-only days are confirmed by the round trip on save.
- The canon assumes a straight radial path and takes orbit radii, not planet positions.

## License

MIT. The bundled IBM Plex fonts (assets/fonts) are under the SIL Open Font License 1.1 (assets/fonts/OFL-LICENSE.txt).
