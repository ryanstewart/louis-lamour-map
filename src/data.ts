export type MentionType = "main" | "scene" | "backstory" | "passing";

export interface Book {
  book_id: string; title: string; series?: string | null; series_no?: number | null; 
  /** Cover number at covers.openlibrary.org. */
  cover?: number;
  chunks_total: number; chunks_labeled: number;
}
export interface Place {
  place_key: string; name: string; canonical: string; place_type: string;
  states: string[]; fictional: boolean;
  /** Set for places outside the US. */
  country?: string;
  /** Missing when no trustworthy match was found. Many local and fictional places never will be. */
  lat?: number; lng?: number; approx?: boolean;
  /** Today's name, when the book uses an older one. */
  modern_name?: string;
  /** Fixed by hand through a correction. */
  corrected?: boolean;
  /** Found by name in the USGS list, without anyone checking it. */
  matched?: boolean;
  /** A whole state, country or continent: counted, but not drawn as a dot. */
  whole?: boolean;
}
/** How many of a book's chunks use a place in each way. */
export interface BookPlace {
  book_id: string; place_key: string;
  n_primary: number; n_scene: number; n_passing: number; n_backstory: number;
  chapters: number[];
  /** Only on the local dev server; the public build has no book text. */
  quote?: string;
}
/** A book/place pair with its type worked out from the counts. */
export interface Mention extends BookPlace { type: MentionType }
export interface Dataset { books: Book[]; places: Place[]; mentions: Mention[] }

// Guesses to tune on real data. A place is a main setting if it's primary in at least
// MAIN_MIN chunks and MAIN_SHARE of the book's labeled chunks, up to MAIN_CAP per book.
export const MAIN_MIN = 2;
// (Only a quarter of chunks have any primary place, so 10% left most books with no main setting.)
export const MAIN_SHARE = 0.05;
export const MAIN_CAP = 5;

export function deriveMentions(books: Book[], bookPlaces: BookPlace[]): Mention[] {
  const byBook = Map.groupBy(bookPlaces, (bp) => bp.book_id);
  return books.flatMap((book) => {
    const own = byBook.get(book.book_id) ?? [];
    const needed = Math.max(MAIN_MIN, Math.ceil(MAIN_SHARE * book.chunks_labeled));
    const main = new Set(own.filter((bp) => bp.n_primary >= needed)
      .sort((a, b) => b.n_primary - a.n_primary || b.n_scene - a.n_scene).slice(0, MAIN_CAP));
    return own.map((bp): Mention => ({
      ...bp,
      type: main.has(bp) ? "main" : bp.n_primary + bp.n_scene ? "scene" : bp.n_backstory ? "backstory" : "passing",
    }));
  });
}

/** Adds quotes from data/quotes.json, if this machine has it. */
async function addQuotes(bookPlaces: BookPlace[]) {
  try {
    const quotes = await (await fetch("/data/quotes.json")).json();
    for (const bp of bookPlaces) bp.quote = quotes[`${bp.book_id}|${bp.place_key}`];
  } catch {
    console.info("No local quotes file; showing places without quotes.");
  }
}

export async function loadData(): Promise<Dataset> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/books.json`);
  if (!res.ok) throw new Error(`Could not load data: ${res.status}`);
  const { books, places, book_places } = await res.json();
  if (import.meta.env.DEV) await addQuotes(book_places); // dropped from the public build
  return { books, places, mentions: deriveMentions(books, book_places) };
}

export interface Filters { passing: boolean; backstory: boolean; query: string; /** Only this book_id. Overrides the search text. */ book?: string }

export function visibleMentions(data: Dataset, { passing, backstory, query, book }: Filters): Mention[] {
  const q = query.trim().toLowerCase();
  const books = new Map(data.books.map((b) => [b.book_id, b]));
  const places = new Map(data.places.map((p) => [p.place_key, p]));
  return data.mentions.filter((m) => {
    if ((m.type === "passing" && !passing) || (m.type === "backstory" && !backstory)) return false;
    if (book) return m.book_id === book;
    if (!q) return true;
    const p = places.get(m.place_key);
    return [books.get(m.book_id)?.title, p?.name, p?.canonical, p?.modern_name].some((s) => s?.toLowerCase().includes(q));
  });
}
