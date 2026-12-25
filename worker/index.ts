// The only server code: stores place corrections sent from the public site. Everything else is static files.
import { checkCorrection } from "../src/corrections";

interface Statement { bind(...values: unknown[]): Statement; run(): Promise<unknown>; first<T>(column: string): Promise<T | null> }
interface Env {
  DB: { prepare(sql: string): Statement };
  REPORT_LIMIT: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const MAX_BYTES = 8_000;
const MAX_STORED = 5_000; // a flood of junk stops here instead of filling the database

const reply = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // Reports can be sent but never read back from here; the owner reads them with `npm run corrections -- pull`.
    if (url.pathname !== "/api/corrections") return reply(404, { error: "Not found." });
    if (request.method !== "POST") return reply(405, { error: "Send reports with POST." });
    if (request.headers.get("Origin") !== url.origin) return reply(403, { error: "Send reports from the map itself." });

    // The address is only used to count recent requests. It isn't stored.
    const { success } = await env.REPORT_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return reply(429, { error: "That's a lot of reports at once. Please try again in a minute." });

    const text = await request.text();
    if (text.length > MAX_BYTES) return reply(413, { error: "That report is too long." });
    let input: unknown;
    try { input = JSON.parse(text); } catch { return reply(400, { error: "Not a correction." }); }
    const correction = checkCorrection(input);
    if (typeof correction === "string") return reply(400, { error: correction });

    try {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS corrections (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, data TEXT NOT NULL)").run();
      const stored = await env.DB.prepare("SELECT COUNT(*) AS n FROM corrections").first<number>("n");
      if ((stored ?? 0) >= MAX_STORED) return reply(503, { error: "The report box is full right now." });
      await env.DB.prepare("INSERT INTO corrections (id, created_at, data) VALUES (?, ?, ?)")
        .bind(crypto.randomUUID(), new Date().toISOString(), JSON.stringify(correction)).run();
    } catch (err) {
      console.error(err);
      return reply(500, { error: "The report couldn't be saved. Please try again later." });
    }
    return reply(201, { message: "Your report was sent. The map changes once it's been reviewed." });
  },
};
