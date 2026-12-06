import { execSync } from "node:child_process";

/**
 * Apply pending migrations to the test database (non-destructive). Tests scope every
 * assertion to rows they create, so no reset/truncate is needed between runs.
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return;
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
}
