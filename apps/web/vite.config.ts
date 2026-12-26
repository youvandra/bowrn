import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { documents } from "./plugins/documents.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), documents()],
  resolve: { conditions: ["bowrn-source", "module", "browser", "development|production"] },
  build: { target: "es2023" },
});
