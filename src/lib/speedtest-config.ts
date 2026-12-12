/** Shared speed measurement settings and result validation for client/server code. */
import { z } from "zod";

export const speedSelectionFields = {
  provider: z.enum(["cloudflare", "librespeed"]).optional(),
  serverId: z.string().trim().max(128).optional(),
  serverUrl: z.string().trim().max(2048).optional(),
};
export const speedSelectionSchema = z.object(speedSelectionFields).superRefine((data, ctx) => {
  if (data.provider !== "librespeed" || data.serverId !== "custom") return;
  try {
    const url = new URL(data.serverUrl ?? "");
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error();
  } catch {
    ctx.addIssue({
      code: "custom",
      path: ["serverUrl"],
      message: "Enter a LibreSpeed backend URL without credentials or query parameters",
    });
  }
});
export type SpeedSelection = z.infer<typeof speedSelectionSchema>;
export const speedResultFields = {
  pingMs: z.number().finite().nonnegative().nullable(),
  downMbps: z.number().finite().nonnegative().nullable(),
  upMbps: z.number().finite().nonnegative().nullable(),
  at: z.number().finite().positive(),
  provider: z.enum(["cloudflare", "librespeed"]).optional(),
  serverId: z.string().max(128).optional(),
  serverName: z.string().max(240).optional(),
  serverUrl: z.string().max(2048).optional(),
};
export const speedResultSchema = z.object(speedResultFields);
