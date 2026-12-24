# Handoff from the Claude chat session (2026-12-24)

Read CLAUDE.md and README.md too. This file holds context that lived in the chat and its project docs.

## Goal
App to visualize and search Louis L'Amour books by the locations in the novels, and pick next reads by place.
Also a fun side project and a way to learn map-app development: explain map concepts as you go.
Owner (Ryan) prefers direct answers and is comfortable with technical depth.

## Requirements
- OpenStreetMap-based, extensively customizable
- Themes: RDR2-style, minimal (Ryan will share reference pictures), terrain, satellite, road
- Zoomed out: books set in each state. Zoomed in: the specific places those books reference
- Book covers as markers are wanted but may be too noisy

## Where things stand
- Starter app unpacked into ~/development/louis-lamour-project. Placeholder books at real towns.
- Stack (proposed, open to change): MapLibre GL JS, TypeScript, Vite, OpenFreeMap tiles, Mapterhorn terrain
- Built, and tested in a headless browser with a blank stand-in base map only.
  Real tiles and terrain are UNVERIFIED. Satellite is untested and needs VITE_ARCGIS_KEY (check Esri terms).
- Frontier theme is a first-pass recolor. Use original textures and icons, not game assets.
- Minimal theme is stock Positron.

## Suggested next steps
1. Check every theme against real tiles in the browser.
2. git init and make a first commit.
3. Design the minimal theme once reference pictures arrive.
4. Write the converter from extraction output to the app's data (below).

## Extraction (being worked on in a separate chat)
- Source: ePUB files in the Windows Documents/Books/Louis L'Amour folder
- Interest in running extraction on a local model (RTX 4090, 24 GB)
- Current labeling rubric: project doc claude/place-label-rubric.md. One JSONL line per ~2,500-word chunk:
  {chunk_id, places: [{place, canonical, place_type, mention_type, evidence, confidence}]}
  mention_type: primary_setting | scene_setting | passing_reference | backstory

## Gap between the rubric output and the app (public/data/books.json)
The app expects books, places and mentions as typed in src/data.ts. A conversion step must:
- map primary_setting -> primary, scene_setting -> scene, passing_reference -> passing
- aggregate chunk results into one mention per book and place
- assign book_id and place_id, and add book metadata and covers
- geocode `canonical` to latitude/longitude, state (full US name), country and precision
  (USGS GNIS is a candidate for US names)
- keep unknown/fictional places and flag them; they need a way to be skipped on the map
- map `evidence` to `quote`, and decide what goes in `chapter` (rubric gives chunk_id only)
