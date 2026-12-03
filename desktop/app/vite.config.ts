import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: { outDir: "build/renderer", emptyOutDir: true },
  // Only `vite build --mode testing` (npm start) keeps the scenario switcher.
  // The release build replaces this with false, so the control is removed.
  define: { __DRAWBRIDGE_DEMO_SCENARIOS__: JSON.stringify(mode === "testing") },
}));
