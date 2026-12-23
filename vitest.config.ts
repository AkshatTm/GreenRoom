import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@config": path.resolve(import.meta.dirname, "config"),
      "@brand": path.resolve(import.meta.dirname, "assets", "brand"),
    },
  },
  test: {
    environment: "node",
    include: ["src/tests/**/*.test.{ts,tsx}"],
  },
});
