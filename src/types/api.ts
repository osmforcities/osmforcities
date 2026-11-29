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

export type TilesStatus = {
  state: "pending" | "done" | "failed" | "none";
  /** "counting" for the count probe, otherwise the tiler's stage. */
  stage?: string;
  progress?: {
    stage?: string;
    bytes?: number;
    pct?: number;
    features?: number;
    total?: number;
  } | null;
  /** When the tiler accepted the bake, ISO. */
  startedAt?: string;
};

export type ApiResponse = z.infer<typeof ApiResponseSchema>;
export type SaveResponse = z.infer<typeof SaveResponseSchema>;
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

export {
  ApiResponseSchema,
  SaveResponseSchema,
  RefreshResponseSchema,
  SaveDatasetSchema,
  UnsaveDatasetSchema,
};
