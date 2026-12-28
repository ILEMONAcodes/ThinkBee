import { z } from "zod";

const configuredUnits = Number(process.env.NEXT_PUBLIC_ONBOARDING_MAX_UNITS ?? 200);
export const maxSetupUnits = Number.isInteger(configuredUnits) && configuredUnits > 0 ? configuredUnits : 200;
export const profileSchema = z.object({
  display_name: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9._-]+$/),
  full_name: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(280),
  country_code: z.string().regex(/^[A-Z]{2}$/),
  area_state: z.string().trim().max(80),
  experience_level: z.enum(["starter", "beginner", "intermediate", "experienced", "commercial", "other"]),
  hive_count: z.number().int().min(0).max(1_000_000),
  organization: z.string().trim().max(160),
  show_experience: z.boolean(),
  show_hive_count: z.boolean(),
  show_organization: z.boolean(),
});
export const farmSchema = z.object({
  name: z.string().trim().min(1).max(120), kind: z.enum(["crops", "bees", "both"]),
  state: z.string().trim().max(80), lga: z.string().trim().max(100),
  hiveCount: z.number().int().min(0).max(maxSetupUnits), hiveType: z.string().trim().max(80),
  crops: z.string().max(2000),
}).superRefine((data, context) => {
  if (data.lga && !data.state) context.addIssue({ code: "custom", path: ["state"], message: "state_required" });
  const crops = cropNames(data.crops);
  if (crops.some((crop) => crop.length > 80) || crops.length + (data.kind === "crops" ? 0 : data.hiveCount) > maxSetupUnits) {
    context.addIssue({ code: "custom", path: ["crops"], message: "unit_limit" });
  }
});
export function cropNames(value: string): string[] { return [...new Set(value.split(",").map((crop) => crop.trim()).filter(Boolean))]; }
export type ProfileFormValues = z.infer<typeof profileSchema>;
export const emptyProfile: ProfileFormValues = {
  display_name: "", full_name: "", bio: "", country_code: "NG", area_state: "",
  experience_level: "beginner", hive_count: 0, organization: "",
  show_experience: true, show_hive_count: false, show_organization: false,
};
export type FarmFormValues = z.infer<typeof farmSchema>;
export const emptyFarm: FarmFormValues = { name: "", kind: "both", state: "", lga: "", hiveCount: 0, hiveType: "", crops: "" };
