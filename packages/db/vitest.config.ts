import { defineConfig } from "vitest/config";
// Integration tests hit a real PostgreSQL at TEST_DATABASE_URL (migrated before the run);
// they are skipped when it is unset.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"], environment: "node", fileParallelism: false, globalSetup: ["test/global-setup.ts"] },
});
