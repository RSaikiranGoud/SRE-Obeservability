import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  test: {
    include: ["src/tests/**/*.{test,spec}.{ts,tsx}"],
    pool: "threads",
    maxWorkers: 1,
    fileParallelism: false,
    environment: "jsdom",
    setupFiles: "./src/tests/setup.ts",
    globals: true,
  },
  server: { port: 5173 },
});
