import "dotenv/config";
import { ensureRuntimeDirs } from "../utils/runtime.js";
import { bootstrapDatabase } from "./bootstrap.js";

ensureRuntimeDirs();
bootstrapDatabase();
