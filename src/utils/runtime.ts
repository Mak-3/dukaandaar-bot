import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export function ensureRuntimeDirs(): void {
  const dbPath = resolve(process.cwd(), process.env.DATABASE_PATH ?? "database.sqlite");
  const outputDir = resolve(process.cwd(), process.env.OUTPUT_DIR ?? "generated");
  mkdirSync(dirname(dbPath), { recursive: true });
  mkdirSync(outputDir, { recursive: true });
}
