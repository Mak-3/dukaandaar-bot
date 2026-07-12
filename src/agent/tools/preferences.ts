import { tool } from "@openai/agents";
import { z } from "zod";
import { preferenceRepo } from "../../repositories/preferenceRepo.js";
import { isValidGstin, VALID_GST_RATES } from "../../utils/validation.js";
import { toolResult } from "./helpers.js";

const EDITABLE_KEYS = [
  "shopName",
  "gstNumber",
  "address",
  "phone",
  "currency",
  "defaultGstRate",
  "defaultPaymentMode",
  "defaultAttaSku",
] as const;

export const setPreference = tool({
  name: "set_preference",
  description:
    "Set a shop preference. Keys: shopName, gstNumber, address, phone, currency, defaultGstRate, defaultPaymentMode (cash/upi/card/credit), defaultAttaSku.",
  parameters: z.object({
    key: z.enum(EDITABLE_KEYS),
    value: z.string(),
  }),
  execute: async (args) => {
    if (args.key === "gstNumber" && !isValidGstin(args.value)) {
      return toolResult(false, `"${args.value}" is not a valid GSTIN.`);
    }
    if (args.key === "defaultGstRate") {
      const rate = Number(args.value);
      if (!(VALID_GST_RATES as readonly number[]).includes(rate)) {
        return toolResult(false, `defaultGstRate must be one of ${VALID_GST_RATES.join(", ")}.`);
      }
    }
    if (args.key === "defaultPaymentMode" && !["cash", "upi", "card", "credit"].includes(args.value)) {
      return toolResult(false, "defaultPaymentMode must be cash, upi, card, or credit.");
    }
    preferenceRepo.set(args.key, args.key === "gstNumber" ? args.value.toUpperCase() : args.value);
    return toolResult(true, `Set ${args.key} = ${args.value}. Preferences persist across /new chats.`);
  },
});

export const getPreferences = tool({
  name: "get_preferences",
  description: "Get current shop profile and preferences.",
  parameters: z.object({}),
  execute: async () => {
    const p = preferenceRepo.getShopProfile();
    const lines = [
      `Shop: ${p.shopName}`,
      `GSTIN: ${p.gstNumber ?? "(not set)"}`,
      `Address: ${p.address ?? "(not set)"}`,
      `Phone: ${p.phone ?? "(not set)"}`,
      `Currency: ${p.currency}`,
      `Default GST: ${p.defaultGstRate}%`,
      `Default payment: ${p.defaultPaymentMode}`,
      `Default atta SKU: ${p.defaultAttaSku ?? "(not set)"}`,
    ].join("\n");
    return toolResult(true, lines, p);
  },
});

export const preferenceTools = [setPreference, getPreferences];
