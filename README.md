# Gudachari

A crime investigation game for browsers, on computers and phones. The full design is in [docs/GAME.md](docs/GAME.md).
Phases 1 (walk around), 2 (investigate), 3 (the first mission, The Ninth Line, at Jetty 9) and 4 (the open city, in grey boxes) are built.
To see the city, choose Explore Visakhapatnam on the start screen. M opens the map.

    npm install
    npm run dev        # then open http://localhost:3000/play
    npm test
    npm run typecheck
    npm run build

- Missions, clues, people and dialogue are JSON files in `src/content`, described by `src/content/schema.ts`.
- Each mission is one complete mystery. Its script is in `docs/scripts`. Solutions and endings are only in `src/server/accuse.ts`, and what breaks each of the killer's lies is only in `src/server/faceoff.ts`.
- Practice cases are hidden in the finished game. Add `?practice` to the address of `/play` to see them.
- `tests/content.test.ts` fails if a mission has a required clue the player cannot reach.
- The 3D models are made by `blender/make_models.py`. Run it with Blender 4.4 (`blender --background --python blender/make_models.py`) to rebuild `public/assets/models/harbour.glb`.
- The earlier first mission, Low Water, is kept in `docs/scripts/retired/low-water`. The game does not use it.
- The covered body is made by `blender/make_sheet.py` (a cloth simulation, about two minutes). The hut and the harbour objects are built in code in `src/game/world/Hut.tsx` and `PierDetails.tsx`. Wood, rust, paint, concrete and cloth surfaces come from `src/game/world/weathered.ts`, so other missions can use them too.
- The saloon and police cars are made by `blender/make_car.py`. The boats, cranes, gateway and hill of Vizag harbour are made by `blender/make_vizag.py`, and [docs/VIZAG.md](docs/VIZAG.md) explains the place. The dock buildings and skyline are built in code in `src/game/world/Dockside.tsx` and the `dock*.ts` files beside it.
- The sounds are real recordings, cut and packed by `audio/make_sounds.py` into `public/assets/sounds.mp3`. `src/game/core/sound.ts` plays and mixes them. `docs/LICENSES.md` lists every recording.
- The film look (glow, contact shadows, colours) is in `src/game/core/CinematicCamera.tsx`. The values to tune are in `LOOK` at the top.
- Detailed people are made by `blender/people` from settings in `people.json`. Run `node blender/people/build.mjs rhea --preview` (or another name from that file), then copy the GLB it makes into `public/assets/models/people`. It needs the MPFB add-on and CC0 asset packs in `~/.cache/ninth-tide-art`.
- The city is plain data in `src/game/world/city.ts`. Districts load and unload by distance (`streaming.ts`), and vehicles are described in `src/game/vehicles/specs.ts`.
- Solutions are in `src/server` and never go to the browser. The Android app is the exception: it plays without a network, so it carries them.
- To make the Android app, run `npm run android`. It writes `gudachari.apk`, copies it to `public` for the download button on the landing page, and needs Android Studio. Run `npm run build` again before `npm start`, because both use `.next`. Raise `versionCode` in `android/app/build.gradle` for every new version.
- To play on a phone, run `npm run build` and `npm start`, then open `http://<this computer's address>:3000/play` on a phone on the same Wi-Fi.
- Add `?fps=30` to the /play address to check that the game plays the same at a lower frame rate.
