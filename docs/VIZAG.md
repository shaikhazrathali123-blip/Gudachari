# Pier 9 in Visakhapatnam harbour

The Ninth Line takes place at Jetty 9, a made-up pier at the mouth of the old harbour of Visakhapatnam (Vizag). The pier is not a real one. What stands round it follows the real harbour, moved closer together so that it can be seen from the pier.

## Where things are

The pier points north in the game, and east towards the sea in the real city. Angles are from the end of the pier: 0 is straight ahead, minus is left.

| Angle | What is there | File |
| --- | --- | --- |
| -90 to -45 | Old town and city, with Kailasagiri and the Eastern Ghats behind | `skylineArt.ts` |
| -40 to -10 | Container terminal with four large cranes | `dockScene.ts` |
| -13 to 45 | Breakwaters, the open sea and ships that wait. The sun comes up at 33 | `skylineArt.ts` |
| 43 to 121 | The hill called Dolphin's Nose, with its lighthouse | `Headland.tsx` |
| Behind | Ross Hill with its church, mosque and temple; refinery tanks and flare; warehouses and houses | `dockBackground.ts` |
| Beside the pier | The fishing fleet | `pier9.ts` |
| On the road | A gateway like the one at the fishing harbour | `pier9.ts` |

## Changing it

- `blender/make_vizag.py` makes the models. Run `blender --background --python blender/make_vizag.py` to rebuild `public/assets/models/vizag.glb`. Add `-- --preview` for pictures in `blender/preview`.
- A material is named after a surface and a colour, such as `wood-8a6a44`. `src/game/world/vizag.ts` turns that into the dock's own surfaces.
- Everything solid is in `PIER_BOXES` in `src/game/world/pier9.ts`. The move to Vizag changed none of it, so clues, people and paths are where they were.

## Sources

The layout follows the map by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). These photographs on Wikimedia Commons (CC BY or CC BY-SA) were looked at for shapes and colours. None of them is in the game or was traced.

- Visakhapatnam seaport from Fishing harbour
- Vizag seaport from Dolphin nose hill lighthouse
- Dolphin nose hill view from RK Beach
- Dolphins Nose and harbor by night at Vizag
- Dolphin nose light house close-up view
- Sunset view of Dolphin's Nose Lighthouse, Yarada Hill
- Vizag Inner fishing harbor 01 and 03
- Panorama of Fishing Harbour in Visakhapatnam
- Visakhapatnam Fishing Harbour, Entrance
- Road in Visakhapatnam Fishing Harbour
- Vizag fishing harbor
- Bird's eye view of Visakhapatnam Port from Ross hill 01 and 10
- Visakhapatnam Port and Dolphin nose mountain from Kailasagiri (May 2019)

## Names

Ids in the code keep their first form (`nora`, `pier-9`), so saved games still load. Players only see the names on the right.

| Id | Name |
| --- | --- |
| rhea | Riya Varma |
| (captain) | Captain Rao |
| lund | Constable Bhavani Naidu |
| nora | Nirmala Devi |
| mina | Meena Vasu |
| walt | Simhadri Appanna |
| otto | Paidi Raju |
| ilan | Kiran Murthy |
| pier-9 | Jetty 9 |
| docklands, civic, heights | Gajuwaka, Siripuram, Kailasagiri |

The few companies named on warehouses and containers are made up. Most buildings and containers carry no name on purpose, so do not add more.
