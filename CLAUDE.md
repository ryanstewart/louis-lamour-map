# L'Amour Book Map

Map app to browse Louis L'Amour books by location and pick the next read.
Owner's goals: learn how map apps are built, and have fun. Explain map concepts as you go.

## Stack
MapLibre GL JS, TypeScript, Vite. Static site, no backend. OpenStreetMap vector tiles from OpenFreeMap.

## Layout
- src/main.ts: map, zoom tiers, markers, side panel, search
- src/themes.ts: one loader per theme
- src/data.ts: data types and filtering
- public/data/books.json: PLACEHOLDER data (made-up books at real towns)

## Data contract (produced by the separate extraction work)
books, places, mentions, as typed in src/data.ts. `state` is the full US state name.
Mention types: primary, scene, passing, backstory. State counts use primary and scene unless toggled.

## Open items
- Minimal theme: waiting on the owner's reference pictures (currently stock Positron)
- Frontier theme: first pass recolor; needs original textures, fonts and icons (no game assets)
- Places outside the US get markers but no state shading
@HANDOFF.md
