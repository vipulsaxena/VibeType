import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// the page around the Unity build: the same panel and letter shapes as the main site
export default defineConfig({ root: fileURLToPath(new URL(".", import.meta.url)), base: "./", publicDir: false, build: { outDir: "../../dist-unity", emptyOutDir: true, chunkSizeWarningLimit: 1200 }, server: { fs: { allow: ["../.."] } } });
