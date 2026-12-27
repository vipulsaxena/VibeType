import { defineConfig } from "vite";

// relative paths, so the build runs from any folder
export default defineConfig({ base: "./", build: { chunkSizeWarningLimit: 1200 } });
