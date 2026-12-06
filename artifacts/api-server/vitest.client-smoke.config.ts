import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/tests/**/*.test.ts",
      "../marketplace/src/lib/**/*.smoke.test.ts",
    ],
    setupFiles: ["src/tests/setup.ts"],
  },
});
