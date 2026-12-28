import { z } from "zod";
import { MAX_REORDER_DAYS, MAX_REORDER_SETTING } from "@/modules/reorder";
import { wholeNumberSchema } from "./fields";

export const reorderSettingSchema = z.strictObject({
  safetyStock: wholeNumberSchema(0, MAX_REORDER_SETTING),
  coverDays: wholeNumberSchema(0, MAX_REORDER_DAYS),
});

export type ReorderSettingValues = z.output<typeof reorderSettingSchema>;

/** For a variant without its own settings. */
export const DEFAULT_REORDER_SETTING: ReorderSettingValues = {
  safetyStock: 0,
  coverDays: 30,
};
