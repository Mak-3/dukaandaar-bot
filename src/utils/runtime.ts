import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export function getStoragePaths(): { databasePath: string; outputDir: string } {
  const volumeMount = process.env.RAILWAY_VOLUME_MOUNT_PATH;
  if (volumeMount) {
    return {
      databasePath: resolve(volumeMount, "database.sqlite"),
      outputDir: resolve(volumeMount, "generated"),
    };
  }
  return {
    databasePath: resolve(process.cwd(), process.env.DATABASE_PATH ?? "database.sqlite"),
    outputDir: resolve(process.cwd(), process.env.OUTPUT_DIR ?? "generated"),
  };
}

export function ensureRuntimeDirs(): void {
  const { databasePath, outputDir } = getStoragePaths();
  mkdirSync(dirname(databasePath), { recursive: true });
  mkdirSync(outputDir, { recursive: true });
}

export function getOutputDir(): string {
  const { outputDir } = getStoragePaths();
  mkdirSync(outputDir, { recursive: true });
  return outputDir;
}
