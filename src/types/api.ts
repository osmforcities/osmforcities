import { z } from "zod";
import {
  SaveDatasetSchema,
  TilesStateSchema,
  UnsaveDatasetSchema,
} from "@/schemas/dataset";

const ApiResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().optional(),
  details: z.string().optional(),
});

const SaveResponseSchema = z.object({
  success: z.boolean(),
  save: z.object({
    id: z.string(),
    userId: z.string(),
    datasetId: z.string(),
    createdAt: z.coerce.date(),
  }),
});

const RefreshResponseSchema = z.object({
  success: z.boolean(),
  tilesState: TilesStateSchema.nullable().optional(),
});

const TilesStatusSchema = z.object({
  state: z.enum(["pending", "done", "failed", "none"]),
  /** "counting" for the count probe, otherwise the tiler's stage. */
  stage: z.string().optional(),
  progress: z
    .object({
      stage: z.string().optional(),
      bytes: z.number().optional(),
      pct: z.number().optional(),
      features: z.number().optional(),
      total: z.number().optional(),
    })
    .nullable()
    .optional(),
  /** When the tiler accepted the bake, ISO. */
  startedAt: z.string().optional(),
});

export type ApiResponse = z.infer<typeof ApiResponseSchema>;
export type SaveResponse = z.infer<typeof SaveResponseSchema>;
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;
export type TilesStatus = z.infer<typeof TilesStatusSchema>;

export {
  ApiResponseSchema,
  SaveResponseSchema,
  RefreshResponseSchema,
  TilesStatusSchema,
  SaveDatasetSchema,
  UnsaveDatasetSchema,
};
