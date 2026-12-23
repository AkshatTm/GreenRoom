import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@config": path.resolve(import.meta.dirname, "config"),
      "@brand": path.resolve(import.meta.dirname, "assets", "brand"),
    },
  },
  define: {
    "import.meta.env.VITE_API": JSON.stringify(mode === "mock" || mode === "web" ? mode : "tauri"),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**", "**/legacy/**", "**/asr/**"],
    },
  },
}));
