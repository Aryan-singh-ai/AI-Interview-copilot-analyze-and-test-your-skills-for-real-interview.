import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Runs the evaluation (npm run evaluate). It is separate from the tests because it
// calls the real AI service, which costs money and gives slightly different results each time.
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
  test: {
    include: ["evaluation/**/*.eval.ts"],
    globalSetup: ["evaluation/setup.ts"],
    testTimeout: 20 * 60_000,
    disableConsoleIntercept: true,
  },
});
