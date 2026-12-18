import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const projectRoot = process.cwd();
const frontendRoot = path.resolve(projectRoot, "frontend");

export default defineConfig({
  root: frontendRoot,
  envDir: projectRoot,
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [projectRoot],
    },
  },
  build: {
    outDir: path.resolve(projectRoot, "dist"),
    emptyOutDir: true,
    chunkSizeWarningLimit: 700,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
