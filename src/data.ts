export type MentionType = "primary" | "scene" | "passing" | "backstory";
export type Precision = "point" | "area" | "region";

export interface Book { book_id: string; title: string; series?: string; year?: number; cover?: string }
export interface Place {
  place_id: string; name: string; state: string; country: string;
  lat: number; lon: number; precision: Precision; fictional: boolean;
}
export interface Mention {
  book_id: string; place_id: string; name_as_written: string;
  type: MentionType; chapter: number; quote: string;
}
export interface Dataset { books: Book[]; places: Place[]; mentions: Mention[] }

export async function loadData(): Promise<Dataset> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/books.json`);
  if (!res.ok) throw new Error(`Could not load data: ${res.status}`);
  return res.json();
}

const SETTING: MentionType[] = ["primary", "scene"];

export function visibleMentions(data: Dataset, includePassing: boolean, query: string): Mention[] {
  const q = query.trim().toLowerCase();
  const books = new Map(data.books.map((b) => [b.book_id, b]));
  const places = new Map(data.places.map((p) => [p.place_id, p]));
  return data.mentions.filter((m) => {
    if (!includePassing && !SETTING.includes(m.type)) return false;
    if (!q) return true;
    const b = books.get(m.book_id);
    const p = places.get(m.place_id);
    return [b?.title, p?.name, p?.state].some((s) => s?.toLowerCase().includes(q));
  });
}
