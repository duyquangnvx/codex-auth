import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { maxWorkers: 4, include: ["src/**/*.test.ts", "lint/rules/**/*.test.js"] },
});
