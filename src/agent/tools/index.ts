import { inventoryTools } from "./inventory.js";
import { billingTools } from "./billing.js";
import { khataTools } from "./khata.js";
import { reportTools } from "./reports.js";
import { preferenceTools } from "./preferences.js";

export const allTools = [
  ...inventoryTools,
  ...billingTools,
  ...khataTools,
  ...reportTools,
  ...preferenceTools,
];
