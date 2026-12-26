import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { documents } from "./plugins/documents.ts";
import { pages } from "./plugins/pages.ts";

/** The policy the server sends, so the browser tests run under the same one. */
const [, policy = ""] =
  /Content-Security-Policy "([^"]+)"/.exec(
    readFileSync(new URL("../../deploy/server/Caddyfile", import.meta.url), "utf8"),
  ) ?? [];
if (!policy) throw new Error("deploy/server/Caddyfile has no Content-Security-Policy.");

export default defineConfig({
  plugins: [react(), tailwindcss(), documents(), pages()],
  resolve: { conditions: ["bowrn-source", "module", "browser", "development|production"] },
  preview: { headers: { "Content-Security-Policy": policy } },
  build: { target: "es2023" },
});
