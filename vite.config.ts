import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const page = (at: string) => fileURLToPath(new URL(at, import.meta.url));

/** The Unity page is the main page with another start, so the two can never drift apart. */
const samePage: Plugin = {
  name: "same-page",
  transformIndexHtml: {
    order: "pre",
    handler: (html, { path }) => (path.includes("unity/page") ? readFileSync(page("index.html"), "utf8").replace("/src/main.ts", "/src/unity/main.ts").replace("<title>", '<meta name="robots" content="noindex" />\n    <title>') : html),
  },
};

// relative paths, so the build runs from any folder
export default defineConfig({ base: "./", plugins: [samePage], build: { chunkSizeWarningLimit: 1200, rollupOptions: { input: { main: page("index.html"), unity: page("unity/page/index.html") } } } });
