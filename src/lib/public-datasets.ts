import { datasetScreen, type ScreenRow } from "@/lib/dataset-screen";

function publicDatasetsEnabled(): boolean {
  return process.env.PUBLIC_DATASETS === "true";
}

export function showsDatasetSignedOut(existing: { isFeatured: boolean } | null): boolean {
  if (!existing) return false;
  return existing.isFeatured || publicDatasetsEnabled();
}

export function isNoIndexDataset(existing: ScreenRow | null): boolean {
  return publicDatasetsEnabled() && existing !== null && datasetScreen(existing) === "empty";
}
