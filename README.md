# L'Amour Book Map

Needs Node 22.12 or newer (check with `node -v`).

    npm install
    npm run dev

Then open the printed localhost address in your Windows browser.

`public/data/books.json` is built from the extraction output in `data/` with `npm run data`.
The raw extraction files are not in git, so a fresh clone uses the built file as is.

`npm run dev` shows book quotes if `data/quotes.json` exists. `npm run build` makes the public site in `dist/`, without quotes.

## Showing one book

Click a cover on the map, or a book in the side panel, to see only that book's places. Click a dot to see every book set there,
or a place name in the panel to fly to it.
The choice is in the URL (`&book=hondo`), so a link opens the same view.

## Fixing places

Click **Fix** next to any place. Search by name, paste GPS coordinates or a map link, or click the map.
Paste a GeoNames ID or geonames.org link to fill in the name and coordinates. On the local dev server the fix applies right away. On the public site it's stored for review:

    npx wrangler login                     # once
    npm run corrections -- pull            # fetch new reports
    npm run corrections                    # list them
    npm run corrections -- accept <id>     # or reject <id>

Then commit `data/corrections.jsonl` and `public/data/books.json`. `npm run data` also writes `data/training/corrections.jsonl`
with the before and after of every affected mention.

## Book covers

Covers load from [Open Library](https://openlibrary.org/dev/docs/api/covers). To change one, find a better cover there, put its number in
`data/covers.json`, and run `npm run data`. `null` shows a plain rectangle.

## Hosting

Cloudflare Workers serves `dist/` as a static site, set up in `wrangler.jsonc`.
Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
