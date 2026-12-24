# Handoff for the map app: data contract, label rules, aggregation

Files next to this one: `place_mentions.jsonl` (one row per place per chunk) and `book_places.json` (one row per book and place, with counts and a derived display type). Both are a DEV SAMPLE: real extractions from 42 of 139 chunks across 3 books (Flint, The Walking Drum, To the Far Blue Mountains). Counts are partial, so display types are illustrative. There are no coordinates yet.

## 1. The four mention types
| extraction label | app type | meaning |
|---|---|---|
| primary_setting | primary | where most of that chunk's action happens |
| scene_setting | scene | action or description happens there, but it is not the chunk's main location |
| passing_reference | passing | named with no event attached: dialogue, thought, comparison, rumor, destination not yet reached, origin |
| backstory | backstory | past events there are recounted or recalled, including by a character in dialogue |

A chunk is about 2,500 words (roughly 8 printed pages). Labels are per chunk. They are NOT per book.

## 2. Combining chunk labels into one type per book and place
Store the counts and derive the display type in the app, so thresholds can change without re-extracting.

Per (book, place_key): n_primary, n_scene, n_passing, n_backstory = number of chunks with that label.
Let N = chunks labeled in that book (all chunks, once the full run is done).
- **main**: n_primary >= max(2, ceil(10% of N)). At most 5 per book (keep the highest n_primary).
- **scene**: else if n_primary + n_scene >= 1
- **backstory**: else if n_backstory >= 1
- **passing**: otherwise
Default map filter shows main + scene. "Passing mentions" checkbox adds passing. Backstory stays hidden unless the user asks for it.
The 10% and the cap of 5 are guesses to tune on real data. Because each chunk is labeled separately, several main settings per book is expected and correct (a travel novel has many).
Region vs town: a big region ("Wales") can be main while its towns are scene. Do not roll towns up into regions yet.

## 3. Row formats
place_mentions.jsonl: book_id, book_title, chapter_no, chapter (label such as "Chapter 18" or a story title), chunk_id, place_key, place (as written), canonical (best full name), place_type, mention_type (app type), quote (at most 12 words from the text), confidence (high/medium/low), human_verified (true if the author checked it).
book_places.json: {books:[{book_id,title,series,series_no,chunks_total,chunks_labeled}], book_places:[{book_id,place_key,place,canonical,place_type,n_primary,n_scene,n_passing,n_backstory,n_chunks_mentioning,chapters[],best_quote{mention_type,quote,chapter_no,chunk_id},display_type}]}
- place_key = slug of the canonical name ("santa-fe-new-mexico-usa"). Unknown or fictional places get "fictional:<book_id>:<slug>". Canonical names from different chunks can still disagree ("Santa Fe, NM" vs "Santa Fe, New Mexico, USA"); a clean-up pass will merge them, so join on place_key and expect it to change.
- chapter_no counts sections in the book's own order (a chapter, or a story in a collection). It is not guaranteed to match the printed chapter number when the ePUB had odd structure.
- Coordinates: none in these files. They will come as a separate places table keyed by place_key (GeoNames and USGS GNIS), with lat, lng, and a match-quality flag. Rivers, ranges, canyons and vanished towns may stay unmatched, so the app must handle places with no point.
- Quotes are copyrighted book text. Keep them short as they are, and do not publish a full-text copy.

## 4. Rubric the labels were made with (v2)

For ONE chunk (about 2,500 words of a novel), list every named PLACE and classify how the chunk uses it.

## What counts as a place
Towns, cities, forts, states/territories/provinces, countries, regions, rivers, creeks, lakes, mountains/ranges/passes/canyons/mesas, trails/roads, named ranches/mines/stage stations/saloons/ships' ports. Include real AND fictional places.
NOT places: people, horses/animals, tribes or nationalities by themselves (Apache, Texan), generic words ("the river", "the town"), ships, titles.
Also NOT places: a ranch, outfit or gang name used as a label for people ("the Kaybar riders", "Baldwin's hands"). Count it only when the text uses it as a location ("rode to the Kaybar", "at the Kaybar ranch").
Do not double count. If "Santa Fe" appears 6 times, list it once.

## mention_type (pick exactly one per place, for THIS chunk)
- primary_setting: where most of the chunk's action takes place (at most 1-2 per chunk; a chunk of travel may have a region or trail as primary).
- scene_setting: action or description happens there, but it is not where most of the chunk happens (a stop along the way, a second location, a place passed through and described).
- passing_reference: named only in dialogue, thought, comparison, rumor, destination-not-yet-reached, or origin of a person/thing; no action occurs there in this chunk.
- backstory: the chunk recounts or recalls past events that happened there, outside the current timeline.

## Tie-breakers (learned from human review)
- Where the characters physically ARE while the chunk's action unfolds decides primary/scene setting, not how often the name appears. A river, trail or region named once as the place the party is travelling along or approaching during the main action can be primary_setting.
- Past events told by a character in dialogue ("he had a run-in with them out on North Plain") are backstory, not passing_reference.
- passing_reference is only for names with no event attached: a destination not yet reached, an origin ("a man from Virginia" with no story), a comparison, a rumor, a generic mention.
- Check every passing_reference you assign against the two rules above before finalizing.

## Output fields per place
- place: the name as written in the text
- canonical: best full name, e.g. "Santa Fe, New Mexico, USA" or "Cordoba, Spain" (use "unknown/fictional" if you cannot tell)
- place_type: town | city | fort | region | state_or_country | river | water | mountain | pass_or_canyon | trail_or_road | ranch_or_site | other
- mention_type: one of the four above
- evidence: a quote of at most 12 words from the chunk showing why
- confidence: high | medium | low

## Output format
JSONL: ONE line per chunk, written with the Write tool to the output path you are given:
{"chunk_id": "...", "places": [ {place, canonical, place_type, mention_type, evidence, confidence}, ... ]}
Be consistent. When unsure between two mention types, choose the less prominent one and set confidence to low or medium.
