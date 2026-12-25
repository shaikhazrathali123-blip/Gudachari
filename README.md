# The Ninth Tide

A crime investigation game for browsers, on computers and phones. The full design is in [docs/GAME.md](docs/GAME.md).
Phases 1 (walk around), 2 (investigate), 3 (the first mission, Low Water, at Pier 9) and 4 (the open city, in grey boxes) are built.
To see the city, choose Explore Port Verity on the start screen. M opens the map.

    npm install
    npm run dev        # then open http://localhost:3000/play
    npm test
    npm run typecheck
    npm run build

- Missions, clues, people and dialogue are JSON files in `src/content`, described by `src/content/schema.ts`.
- `tests/content.test.ts` fails if a mission has a required clue the player cannot reach.
- The 3D models are made by `blender/make_models.py`. Run it with Blender 4.4 (`blender --background --python blender/make_models.py`) to rebuild `public/assets/models/harbour.glb`.
- The city is plain data in `src/game/world/city.ts`. Districts load and unload by distance (`streaming.ts`), and vehicles are described in `src/game/vehicles/specs.ts`.
- Solutions are in `src/server` and never go to the browser.
- To play on a phone, run `npm run build` and `npm start`, then open `http://<this computer's address>:3000/play` on a phone on the same Wi-Fi.
- Add `?fps=30` to the /play address to check that the game plays the same at a lower frame rate.
