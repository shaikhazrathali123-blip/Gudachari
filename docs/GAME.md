# Gudachari: game design and build guide

> **Changed:** the game is now released as one complete mystery each week, with a new crime, suspects and killer every time. The ten-part story below is no longer the plan, because its killer is caught in the first mission. The finished script of each mission is in `docs/scripts`. The systems, limits and style rules below still apply.

Dec 25, 2026 · @Hazrath

## The game in one page

Gudachari is a single-player, third-person crime thriller that runs in a desktop browser. You play Detective Riya Varma, who drives and walks around a small open city, collects clues, questions suspects and decides who to accuse.

**The hook:** a reporter is found drowned under Jetty 9. Eight earlier drownings were closed as accidents. The game lets you accuse the wrong person, and the story carries on with that mistake.

**What you do, over and over:**

1. Pick a lead on the city map.
2. Drive there, or sneak in if you are not welcome.
3. Search the scene and collect clues.
4. Question people, and use clues to catch their lies.
5. Link clues on the evidence board to make a deduction.
6. The deduction opens the next location or mission.

**How it borrows from GTA:** free roaming, cars, chases, police heat, side jobs and a mission map. The city, story, characters, names and art are all original, so nothing is copied from Rockstar’s games.

**Realistic scope:** GTA-sized worlds take very large studios. This plan targets one dense city of about 800 × 800 metres, 10 missions and roughly 4 hours of play. Realism comes from lighting, rain, sound and detailed crime scenes, not from map size.

## Story and solution

The killer is Nirmala Devi, the friendly tide engineer who helps you from Mission 1. Fix the truth first, then place clues that point to it, so the mystery is fair.

### Characters

| Character | Role | What they hide |
| --- | --- | --- |
| Riya Varma | Player, detective | Her mentor closed the cases she is reopening |
| Kiran Murthy | Victim, reporter at the Vizag Courier | He had linked all eight drownings |
| Nirmala Devi | City tide engineer, expert witness | She runs the tunnel route and opened the gate that killed him |
| Victor Calder | Owner of Calder Marine | He smuggles through the tunnels and pays Nirmala, but did not kill Kiran |
| Captain Tomas Rao | Riya’s boss and mentor | He took money to close the eight cases |
| Jonah Reyes | Dockworker, Kiran’s source | He saw the ninth victim enter the tunnel and ran |
| Dr. Edda Lorne | Pathologist | Nothing; Rao told her to skip a water test |

### What really happened

| Time | Event |
| --- | --- |
| 22:30 | Kiran enters the storm tunnels to meet Jonah |
| 23:10 | Nirmala opens Gate 4 remotely and the tunnel floods |
| 23:18 | Kiran’s watch stops |
| 23:45 | Nirmala appears on the control room camera, building her alibi |
| 23:50 | Real high tide |
| 05:40 | A fisherman finds the body under Jetty 9 |

### The lie that solves the case

Nirmala gives you a tide table that puts high tide at 00:30, which is 40 minutes late. That moves the death into the period when she is on camera and Calder has no alibi.

Three clues break the lie: the stopped watch, the harbour gauge printout, and storm water in Kiran’s lungs instead of sea water. The player can hold all three by Mission 7.

### Endings

| Your choice | Result |
| --- | --- |
| Accuse Nirmala with all three key clues | She is convicted and the eight cases reopen |
| Accuse Nirmala with missing clues | She walks free, and a tenth body appears |
| Accuse Calder | The wrong man is jailed for murder; Nirmala thanks you |
| Expose or protect Rao | Changes the final scene of any ending |

## City map

Visakhapatnam is a rainy port city with five districts above ground and one hidden network below. The tunnels are the secret shape of the case: they join the places that seem unrelated.

*Diagram: The storm tunnels connect three districts of Visakhapatnam (Visakhapatnam · five districts and the tunnels)*

Kailasagiri · Villas, hill roads, city views · Calder's house and gala · Mission 5\
Siripuram · Police HQ, archive, lab · Tide control room · Missions 4 and 8\
Old Town · Alleys, market, rooftops · Kiran's flat, Vizag Courier · Mission 2\
Storm tunnels (underground) · Gate 4, flood chamber, smuggling route. Mission 9\
Gajuwaka · Container yard, cranes, warehouses · Calder Marine offices, Jonah's boat · Missions 3 and 6\
Harbour · Jetty 9 crime scene, fish market · Harbour gauge station, sea wall · Missions 1 and 7\
Bay of Bengal

**Map rules**

- Each district loads as its own chunk, so the browser never holds the whole city at full detail.
- Every district has one tall landmark, so players can find their way without the map.
- About 12 interiors can be entered. Other doors are clearly closed.
- Mission 10 uses the whole city for the final chase.

**Atmosphere:** the time of day and the weather are set by the mission during story scenes and change freely while roaming. Not every case is dark or wet.

**Series look:** the title page, loading screen, start menu and app icon are dark and cinematic, like a film: the title page opens on Riya with a torch on an empty, misty road at night, with her car behind her, no buildings, and few words in clean, open letters that glow in the mist, with a beam of light that passes over the title and the button. The loading screen is one wide shot of Riya far away, a black shape against the lights of her car in the mist, and the camera comes nearer as the game loads. The start menu cuts to her face in the mist, with only the case of the week and its button. Earlier cases and practice open as a list from a small link. There are no buildings behind any of them. Blue is only for buttons. They belong to no case and stay the same every week. The code is in `src/brand`. When a case is released, change `src/content/current.ts`, which holds its text, its scene and its suspects, and put its poster (600 by 800) in `public/assets/art/posters` and its suspects in `public/assets/art/suspects`. The art is made by `blender/art/make_art.py`, and `blender/art/save_art.py` saves the title page, loading screen and start menu pictures for the web. Screens inside a mission keep the dark panels, so that they can be read over the scene.

## Missions

Ten missions tell the main story, and each one teaches or combines a skill. Missions 3 and 4 can be played in either order.

| # | Mission | District | Main play | Key clue | Opens |
| --- | --- | --- | --- | --- | --- |
| 1 | Low Water | Harbour | Search the crime scene | Watch stopped at 23:18 | Kiran’s flat |
| 2 | Last Byline | Old Town | Search, then a foot chase | Torn map with eight marks | Missions 3 and 4 |
| 3 | Paper Boats | Gajuwaka | Tail a car, question Jonah | Jonah saw Kiran enter a tunnel | Calder Marine |
| 4 | Eight Names | Siripuram | Archive and map puzzle | Rao signed all eight files | Calder Marine |
| 5 | The Benefactor | Kailasagiri | Gala, social stealth, interview | Payments to an unnamed engineer | Container yard |
| 6 | Red Container | Gajuwaka | Night stealth, car chase | Gate 4 key card log | Lab results |
| 7 | Wrong Tide | Harbour | Lab work and a contradiction puzzle | Gauge shows high tide at 23:50 | Nirmala as a suspect |
| 8 | Badge and Gun | Siripuram | Escape a police search | Rao’s private ledger | Tunnels |
| 9 | Gate Four | Storm tunnels | Timed escape from rising water | Remote access record at 23:10 | Accusation |
| 10 | The Ninth Tide | Whole city | Accuse, then the final chase | None; uses what you found | Ending |

### Mission 1 in detail: Low Water

**Replaced.** The first mission is now The Ninth Line, described in [scripts/m01-the-ninth-line-v2.md](scripts/m01-the-ninth-line-v2.md). What follows is the first plan, kept for reference.

1. **Opening:** 05:55, heavy rain. Riya drives to Jetty 9 while Rao briefs her by radio.
2. **Talk:** the fisherman says he found the body at 05:40.
3. **Search:** find 5 clues inside the police tape: the watch, a press card, a wet notebook, scraped knuckles and concrete dust on the coat.
4. **Inspect:** rotate the watch in 3D and read the time.
5. **Meet Nirmala:** she offers help and hands over the false tide table. Nothing marks it as suspicious.
6. **Deduce:** link concrete dust and scraped knuckles to conclude that he did not die at the jetty.
7. **End:** the press card address puts Kiran’s flat on the map.

**If the player misses clues:** only the press card is required to finish. Missed clues can be recovered later at the evidence room, at a cost of case time.

### Side jobs

- **Cold cases:** eight short investigations, one for each earlier victim. Each gives evidence that strengthens the final accusation.
- **Radio calls:** small random events such as a stolen car, a missing person or a break-in.
- **Informants:** favours that unlock shortcuts, safe houses or cheaper repairs.

## Gameplay systems

Investigation comes first and action supports it. If time runs short, cut traffic and side jobs before cutting anything about clues.

### Clues

- **Types:** physical, document, photo, statement and lab result.
- **Finding:** hold a key to enter Focus. The world dims and nearby points of interest give a soft sound and glow. An accessibility option makes them brighter.
- **Inspecting:** rotate and zoom a 3D object. Some clues have a hidden second detail, such as writing on the back.
- **Lab:** send a clue to Dr. Lorne. The result arrives after 5 minutes of play.

### Evidence board

Clues appear as numbered exhibits with photographs on a dark board. Drag a string between two or three cards to test a deduction. The number on a solved string matches the conclusion beside the board. People Riya has met are listed with their portraits.

- A correct link creates a deduction card and can open a location.
- A wrong link gives a short thought from Riya, not a penalty.
- After three wrong tries, a hint appears if the player asks for it.

### Language

Everything people say is written in Telugish (Telugu in English letters): dialogue, questioning, radio and written statements. Clues, conclusions, objectives and menus are in English.

Players can choose Telugu or English speech on the start screen and in the pause menu. English is looked up when a line is shown, in `src/content/english.json`. Lines from the face-off are in `src/server/english.ts`, because they give away the killer. Every new spoken line needs an entry; `tests/language.test.ts` fails without one.

### Interrogation

Each statement gives three choices: **Believe**, **Press** or **Show evidence**. Every suspect has a trust value and a pressure value from 0 to 100.

- Showing the right clue exposes a lie and raises pressure.
- Showing the wrong clue lowers trust, and at 0 the suspect asks for a lawyer.
- Press works on nervous suspects and fails on calm ones, such as Nirmala.

### Map and navigation

- A full city map shows leads, missions, side jobs and safe houses.
- A minimap shows the route, police search areas and nearby points of interest.
- Some leads show only a rough area, so the player has to look for the exact place.

### Driving

Use arcade handling with some weight: easy to drive, with grip that drops in rain. Launch with three vehicles: Riya’s saloon, a van and a fast coupe. Damage changes the look and top speed, and cars never explode.

### Stealth and combat

- Guards have a sight cone and a hearing radius, and move from calm to suspicious to alert.
- Combat is short and risky: dodge, shove, arrest, and a pistol with limited ammunition.
- Shooting an unarmed person fails the mission. Riya is a detective, not a criminal.

### Heat

Heat runs from 0 to 3 and only matters in restricted areas and after Mission 8.

| Level | Response | How to lose it |
| --- | --- | --- |
| 1 | Officers search the area | Leave the search circle |
| 2 | Two patrol cars chase | Break sight for 20 seconds |
| 3 | Roadblocks and more cars | Break sight for 40 seconds, or change vehicle |

### Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move, or drive | WASD | Left stick, triggers |
| Look | Mouse | Right stick |
| Interact, or enter car | E | X |
| Focus | Hold Q | Left bumper |
| Sprint, or handbrake | Shift, Space | A, B |
| Evidence board | Tab | View button |
| Shove, arrest, fire (on foot in the city) | F, G, R | B, Y, right trigger |
| Map | M | D-pad up |

## Tech stack and architecture

Next.js runs the website and backend, and React Three Fiber runs the 3D game inside one browser-only page. Missions are data files, so new missions need little new code.

*Diagram: The game runs in the browser; the server keeps saves and the solution (System architecture · browser, backend and storage)*

Player's browser\
3D world · Three.js, React Three Fiber · Rapier physics, NPC paths\
Game screens · HUD, map, evidence board · Dialogue, menus, settings\
Mission engine · Reads mission data files · Objectives, triggers, clues\
Game state (Zustand) · The one shared record of clues, objectives, heat, trust and position\
models, textures, audio\
save, load, accuse\
Asset storage and CDN · One file set per district · Made in Blender\
Next.js backend · Accounts and cloud saves · Checks the accusation\
PostgreSQL · Users, saves, results

### Libraries

Versions are the latest on npm on 25 December 2026. Pin them exactly, because 3D libraries often break between releases.

| Job | Library | Version |
| --- | --- | --- |
| Website and backend | next | 16.5.3 |
| UI | react | 19.3.1 |
| 3D engine | three | 0.188.0 |
| Three.js in React | @react-three/fiber | 9.8.2 |
| 3D helpers | @react-three/drei | 10.7.9 |
| Physics and vehicles | @react-three/rapier | 2.2.0 |
| Screen effects | @react-three/postprocessing | 3.2.2 |
| Game state | zustand | 5.1.1 |
| NPC pathfinding | recast-navigation | 0.44.0 |
| Sound | howler | 2.2.4 |
| Data checking | zod | 4.6.7 |
| Accounts | better-auth | 1.7.32 |
| Database access | prisma | 8.0.1 |
| Model compression | @gltf-transform/cli | 4.5.1 |
| Tests | vitest, @playwright/test | 5.1.2, 1.66.1 |

Start with the WebGL renderer. The screen effects library is built for it, and it works on more computers than WebGPU.

### Project folders

```text
src/
  app/                 pages and backend routes
    play/              the game page (browser only)
    api/saves/         save and load
    api/accuse/        checks the final accusation
  game/
    core/              game loop, input, camera, saving
    world/             district loading, weather, time of day
    player/            movement and animation
    vehicles/          driving and traffic
    ai/                guards, police, pedestrians
    investigation/     clues, board, interrogation
    missions/          mission engine
    ui/                HUD, map, menus
  content/
    missions/          one JSON file per mission
    clues/  dialogue/  characters/
  server/              database, accounts, solution (never sent to the browser)
blender/               .blend files and export scripts
public/assets/         exported models, textures and audio
```

### Mission file example

```json
{
  "id": "m01-low-water",
  "title": "Low Water",
  "district": "harbour",
  "setting": { "time": "05:55", "weather": "heavy-rain" },
  "objectives": [
    { "id": "drive", "type": "reach", "target": "pier-9" },
    { "id": "fisherman", "type": "talk", "target": "npc-fisherman" },
    {
      "id": "search",
      "type": "collect",
      "required": ["press-card"],
      "optional": ["watch", "notebook", "knuckles", "concrete-dust"]
    },
    { "id": "nora", "type": "talk", "target": "npc-nora", "gives": ["tide-table"] },
    {
      "id": "deduce",
      "type": "deduction",
      "links": ["concrete-dust", "knuckles"],
      "optional": true
    }
  ],
  "onComplete": { "unlock": ["m02-last-byline"] }
}
```

### Backend data

| Table | Holds |
| --- | --- |
| User, Session | Accounts; guests can play without one |
| SaveSlot | User, slot number, save version, game state, play time, last saved |
| CaseResult | User, accused suspect, clues used, ending, date |

**Two rules to keep:**

- Save to the browser first, then to the cloud, so a lost connection never loses progress.
- Keep the solution on the server. The browser sends the accused suspect and clue IDs, and the server returns the ending.

## Blender and realistic graphics

Blender makes the models, and the game loads them as compressed GLB files. Python scripts can build and export simple scenes, so Claude can write much of this work for you to run.

### From Blender to the game

1. **Block out** the district with plain boxes at real scale: 1 Blender unit = 1 metre.
2. **Build a modular kit:** walls, windows, doors, roofs, kerbs, pipes and signs that snap to a 2-metre grid.
3. **Texture** with PBR materials: base colour, normal, roughness, metalness and ambient occlusion.
4. **Bake** soft shadows and bounced light for static buildings.
5. **Make detail levels:** full, about 40% and about 10% of the triangles.
6. **Add collision shapes** as simple boxes named with the ending `_col`.
7. **Export** each district and prop as GLB.
8. **Compress** the GLB: Meshopt for shapes, KTX2 for textures.
9. **Check** in the game against the performance limits below.

This runs an export script without opening Blender, using the Blender 4.4 already on your PC:

```powershell
& "C:\Program Files\Blender Foundation\Blender 4.4\blender.exe" --background blender\harbour.blend --python blender\export_district.py
```

### Naming

| Type | Pattern | Example |
| --- | --- | --- |
| Building part | `env_<district>_<part>_<nn>` | `env_harbour_wall_03` |
| Clue | `clue_<name>` | `clue_watch` |
| Detail level | ends in `_lod0` to `_lod2` | `env_harbour_crane_01_lod1` |
| Trigger area | `trig_<mission>_<name>` | `trig_m01_pier9` |

### What makes it look real

In order of effect for the work involved:

1. **Wet streets:** low roughness, puddle masks and reflections of street lights.
2. **Lighting:** HDRI sky light, baked light, and one shadow-casting sun or moon.
3. **Fog and rain:** distance fog, rain streaks, splashes and drips on the camera.
4. **Screen effects:** ambient occlusion, gentle bloom, colour grading and light film grain.
5. **Sound:** rain on different surfaces, distant ships, footsteps by material.
6. **Characters:** motion-captured animation and good clothing. Keep faces in shadow or at mid-distance, since faces are the hardest part to make real.

### Performance limits

These are starting targets for 60 frames a second on a mid-range laptop at 1080p. Adjust them after testing Mission 1.

| Item | Limit |
| --- | --- |
| Draw calls per frame | 300 |
| Visible triangles | 1 million |
| Texture memory | 512 MB |
| First download before play | 25 MB |
| Each district download | 15 MB |
| Shadow-casting lights | 1 main, 2 local |
| Active pedestrians and cars | 20 and 12 |

### Where to get assets

- [Poly Haven](https://polyhaven.com): HDRIs, textures and models.
- [ambientCG](https://ambientcg.com): PBR textures.
- [Mixamo](https://www.mixamo.com): character animation.
- [Freesound](https://freesound.org): sound effects.

Check and record the licence of every asset, since terms differ even within one site. Never use models or audio taken from GTA or other games.

## Build plan

Build in nine phases, and finish Mission 1 before building the city. Do not start a phase until the one before it passes its check.

1. **Walk around.** Project setup, player, camera and collisions in a grey test area.
   - Passes when: you can walk, run and climb stairs at 60 frames a second.
2. **Investigate.** Clues, inspection, evidence board, dialogue and interrogation.
   - Passes when: one test case can be solved from start to finish.
3. **Finish Mission 1.** Jetty 9 with real models, rain, sound and save.
   - Passes when: five people who have never seen it finish it without help.
4. **Open the city.** All five districts as grey boxes, loading in chunks, plus driving and the map.
   - Passes when: you can drive across the whole city with no freeze over 100 milliseconds.
5. **Bring it to life.** Pedestrians, traffic, guards, stealth and police heat.
   - Passes when: you can start a chase, escape it and get caught.
6. **Make it look real.** Blender models, lighting and weather for every district.
   - Passes when: each district stays inside the performance limits.
7. **Accounts and saves.** Sign-in, cloud saves and the accusation check.
   - Passes when: a save made on one computer loads on another.
8. **Build Missions 2 to 10.** Then the side jobs and all endings.
   - Passes when: every ending can be reached from a new game.
9. **Polish and launch.** Tutorial, settings, accessibility, testing and hosting.
   - Passes when: every item in the launch checklist is ticked.

Phase 3 is the decision point. If Mission 1 is not fun, fix the investigation there, because a bigger city will not fix it.

## Prompts to build it

Save this guide as `docs/GAME.md` in the project folder. Paste the master prompt first, then one phase prompt at a time.

### Master prompt

```text
You are the lead developer of Gudachari, a third-person crime investigation game that runs in a desktop browser. Read docs/GAME.md before you do anything. It is the source of truth for story, missions, systems, folders, versions and performance limits.

THE GAME
The player is Detective Riya Varma in Visakhapatnam, a small rainy port city. She drives and walks between crime scenes, collects clues, questions suspects, links clues on an evidence board and finally accuses someone. The player can accuse the wrong person. Tone: tense, grounded, night-time thriller. Investigation matters more than action.

TECH
Next.js App Router, TypeScript in strict mode, React Three Fiber, drei, Rapier, Zustand, Zod, Prisma with PostgreSQL. Use the exact versions in docs/GAME.md. Use the WebGL renderer.

RULES
1. Load the 3D game only in the browser, never during server rendering.
2. Never set React state inside the frame loop. Change objects through refs, and read Zustand with getState().
3. Make movement and physics independent of frame rate.
4. Create no new objects inside the frame loop. Reuse vectors and use instancing for repeated models.
5. Keep missions, clues and dialogue in JSON files under src/content, checked with Zod. Put no mission-specific logic in engine code.
6. Keep the solution and ending rules in src/server only. They must never reach the browser bundle.
7. Give every save a version number and a way to upgrade old saves.
8. Stay inside the performance limits. Add a debug panel, opened with F3, that shows frame rate, draw calls, triangles and memory.
9. Use simple placeholder shapes until a real model exists. Load models through one asset list, so swapping them needs no code change.
10. Use only original names, story and art, and only assets whose licence allows it. Record each one in docs/LICENSES.md.

HOW TO WORK
- Work on one phase at a time. First list the files you will create or change, then build.
- Write unit tests for the mission engine, clue links, interrogation and saves.
- After each phase, run the type check, tests and production build. Then open the game in a browser, play the new part and report what you saw, including anything that failed.
- Do not start the next phase until I say so.

Confirm that you have read docs/GAME.md, list anything unclear or contradictory, and wait for the Phase 1 prompt.
```

### Phase 1: walk around

```text
Build Phase 1. Set up the project and folders from docs/GAME.md. Create a /play page with a grey test area containing ramps, stairs, walls, a doorway and crates.

Add a third-person player with a Rapier character controller: walk, sprint, crouch, slopes and stairs. Add an over-the-shoulder camera that does not pass through walls. Support keyboard, mouse and gamepad through one input layer with keys that can be changed. Add a pause menu, a loading screen and the F3 debug panel.

Done when: the player cannot fall through or get stuck in the test area, movement feels the same at 30 and 144 frames a second, and the production build passes.
```

### Phase 2: investigate

```text
Build Phase 2 in the test area.

1. Focus mode: hold Q to dim the world and highlight nearby points of interest.
2. Clue inspection: rotate and zoom a 3D object, with an optional hidden detail.
3. Evidence board: drag clue cards, link two or three with string, and test the link against deduction data.
4. Dialogue: branching JSON with conditions and effects.
5. Interrogation: Believe, Press or Show evidence, with trust and pressure from 0 to 100.
6. Mission engine: objective types reach, talk, collect, inspect, deduction, tail, escape and timer.
7. Saves in IndexedDB, with an automatic save after each objective.

Add a small test case with 1 victim, 4 clues, 2 suspects and 1 lie. Include a test that fails if any mission has a required clue the player cannot reach.

Done when: the test case can be solved from start to finish, and reloading the page restores it exactly.
```

### Phase 3: finish Mission 1

```text
Build Mission 1, Low Water, exactly as described in docs/GAME.md. Build only the Jetty 9 area and a short road leading to it.

Add a simple drivable car for the opening, heavy rain, wet ground with reflections, fog, a dawn sky, police lights, the fisherman, Nirmala and Rao's radio briefing with subtitles. Add layered rain and harbour sound. Nirmala's tide table must say 00:30 and must not be highlighted as suspicious.

Done when: the mission can be played from the title screen to the end card, only the press card is required, and it stays inside the performance limits.
```

### Phase 4: open the city

```text
Build Phase 4. Lay out the five districts and tunnels from the city map in grey boxes, at real scale, about 800 by 800 metres. Give each district one tall landmark.

Load and unload districts by distance, with no visible gap. Add the saloon, van and coupe with arcade handling and lower grip in rain. Add entering and leaving vehicles, a chase camera, damage, a full-screen map, a minimap and road routes to a chosen marker.

Done when: driving across the whole city causes no freeze over 100 milliseconds, and memory stops growing after three laps.
```

### Phase 5: bring it to life

```text
Build Phase 5. Add pedestrians and traffic with object pooling, up to 20 people and 12 cars. Cars follow lanes, stop at lights and avoid the player.

Add guards with sight cones, hearing and calm, suspicious and alert states. Add stealth, shoving, arrest and limited pistol combat. Add heat levels 0 to 3 as described in docs/GAME.md. Run AI decisions 5 to 10 times a second, not every frame. Add debug drawing for sight cones and paths.

Done when: a chase can be started, escaped and lost, and AI takes under 3 milliseconds per frame.
```

### Phase 6: Blender art

Run this once per district, changing the district name.

```text
Build the art pipeline and then the Harbour district.

Write Blender 4.4 Python scripts in the blender folder that: create a modular building kit on a 2-metre grid, place it from a layout file, assign PBR materials, create detail levels, add _col collision boxes, check names and export GLB. The scripts must run with blender --background --python. Then add an npm script that compresses the GLB files with Meshopt and KTX2 and prints a size and triangle report.

Replace the grey boxes with the exported models. Add wet street materials, baked lighting, street lights, HDRI sky, day and night, and rain and fog levels. Add Low, Medium and High graphics settings.

Done when: the district stays inside every performance limit on Medium, and you have shown me screenshots at noon, dusk and rainy night.
```

### Phase 7: accounts and saves

```text
Build Phase 7. Add sign-in with better-auth, guest play, and the PostgreSQL tables from docs/GAME.md. Add three save slots. Save to the browser first, then sync to the cloud. If the two differ, show both with their dates and let the player choose.

Add the /api/accuse route. It receives a suspect and clue IDs, checks them against the player's save and returns the ending. Validate all input with Zod, limit repeated requests and check that players can only read their own saves.

Done when: a save moves between two browsers, one player cannot open another's save, and a search of the browser bundle does not find the solution.
```

### Phase 8: the other missions

Run this once per mission, changing the number.

```text
Build Mission 2 from docs/GAME.md. First write a one-page plan: beats, objectives, clues, dialogue, what happens on failure and what a player who missed clues will see. Wait for my approval.

Then create the content files, any new objective type, the location, dialogue with subtitles and sound cues. Check that every new fact agrees with the timeline and the solution.

Done when: the mission works with all clues, with only required clues, after failing once and after reloading in the middle.
```

### Phase 9: polish and launch

```text
Build Phase 9. Add a title screen, natural tutorial hints, settings for graphics, sound and controls, subtitles with size options, a colour-blind mode, a setting to reduce camera shake, and hints that the player can ask for.

Write Playwright tests that start a new game, finish Mission 1, save, reload and reach each ending using a debug shortcut that is removed from production. Test Chrome, Edge, Firefox and Safari. Add error reporting and an unsupported-device message.

Go through the launch checklist in docs/GAME.md, report each item as pass or fail with evidence, and fix the failures. Do not deploy until I approve.
```

## Risks and launch checklist

The biggest risk is building too much city before the detective work is fun.

| Risk | What to do |
| --- | --- |
| Scope grows too large | Keep to the phase order; cut side jobs and traffic first |
| Game runs slowly | Check the F3 panel after every phase, not only at the end |
| Downloads are too big | Load by district and compress every model and texture |
| Mystery is too easy or unfair | Watch new players, and count how many suspect Nirmala before Mission 7 |
| Characters look fake | Use distance, shadow and good voice acting |
| Too close to GTA | Use original names, map, logo, interface and music |

### Launch checklist

- [ ] All 10 missions finish from a new game
- [ ] Every ending can be reached
- [ ] No mission can get stuck after missing clues, failing or reloading
- [ ] Medium graphics hold 60 frames a second on the test laptop
- [ ] First download is 25 MB or less
- [ ] Works in Chrome, Edge, Firefox and Safari
- [ ] Works with keyboard, mouse and gamepad
- [ ] Subtitles cover all speech
- [ ] Players can only open their own saves
- [ ] The solution is not in the browser files
- [ ] Every asset has a recorded licence
- [ ] Content warning, privacy page and age rating are ready
