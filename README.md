# L'Amour Book Map

Needs Node 22.12 or newer (check with `node -v`).

    npm install
    npm run dev

Then open the printed localhost address in your Windows browser.

`public/data/books.json` is built from the extraction output in `data/` with `npm run data`.
The raw extraction files are not in git, so a fresh clone uses the built file as is.

`npm run dev` shows book quotes if `data/quotes.json` exists. `npm run build` makes the public site in `dist/`, without quotes.
For the Satellite theme, copy `.env.example` to `.env.local` and add an ArcGIS API key.
