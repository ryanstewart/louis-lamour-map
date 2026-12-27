import { randomUUID } from "node:crypto";
import { defineConfig, type Plugin } from "vite";
import { checkCorrection } from "./src/corrections";

/**
 * Stands in for the Cloudflare Worker during `npm run dev`. Fixes made here are the owner's own, so
 * they're saved as accepted and the map data is rebuilt right away.
 */
function localCorrections(): Plugin {
  return {
    name: "local-corrections",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/corrections", async (req, res) => {
        const reply = (status: number, body: object) => {
          res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
        };
        if (req.method !== "POST" || req.headers.origin !== `http://${req.headers.host}`) return reply(403, { error: "Not allowed." });
        try {
          let text = "";
          for await (const chunk of req) if ((text += chunk).length > 8000) return reply(413, { error: "That report is too long." });
          const correction = checkCorrection(JSON.parse(text));
          if (typeof correction === "string") return reply(400, { error: correction });
          // @ts-expect-error plain JavaScript module
          const { addCorrection, rebuild } = await import("./scripts/corrections.mjs");
          addCorrection({ id: randomUUID(), created_at: new Date().toISOString(), from: "local", status: "accepted", ...correction });
          try {
            server.config.logger.info(rebuild());
            reply(200, { applied: true });
          } catch (err) {
            server.config.logger.error(String(err));
            reply(200, { message: "Saved to data/corrections.jsonl, but the map data couldn't be rebuilt. See the dev server's output." });
          }
        } catch (err) {
          reply(500, { error: String(err) });
        }
      });
    },
  };
}

/** Loads and saves for the GNIS review page, /review.html. */
function gnisReview(): Plugin {
  return {
    name: "gnis-review",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/gnis-review", async (req, res) => {
        const reply = (status: number, body: object) => { res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body)); };
        try {
          // @ts-expect-error plain JavaScript module
          const { load, decide } = await import("./scripts/review-server.mjs");
          if (req.method === "GET") return reply(200, load());
          if (req.method !== "POST" || req.headers.origin !== `http://${req.headers.host}`) return reply(403, { error: "Not allowed." });
          let text = "";
          for await (const chunk of req) if ((text += chunk).length > 40_000) return reply(413, { error: "Too long." });
          const error = decide(JSON.parse(text));
          reply(error ? 400 : 200, error ? { error } : { saved: true });
        } catch (err) {
          reply(500, { error: String(err) });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [localCorrections(), gnisReview()],
  worker: { format: "es" },
  build: { target: "es2022" },
  // Saving a fix writes here; the page reloads itself once the rebuild is done.
  // Only these two are ignored: Vite can't serve a new file in public/ unless it sees it appear.
  server: { watch: { ignored: [`${import.meta.dirname}/data/**`, `${import.meta.dirname}/public/data/books.json`] } },
});
