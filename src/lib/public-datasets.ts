import { datasetScreen, type ScreenRow } from "@/lib/dataset-screen";
import { tilerEnabled } from "@/lib/tiler/client";

export function publicDatasetsEnabled(): boolean {
  return process.env.PUBLIC_DATASETS === "true";
}

export function signedOutCreatesPerHour(): number {
  const budget = Number.parseInt(process.env.ANON_DATASET_CREATE_PER_HOUR ?? "", 10);
  return Number.isNaN(budget) || budget < 0 ? 0 : budget;
}

export function showsDatasetSignedOut(existing: { isFeatured: boolean } | null): boolean {
  if (!existing) return false;
  return existing.isFeatured || publicDatasetsEnabled();
}

export function createsDatasetSignedOut(existing: { isFeatured: boolean } | null): boolean {
  return existing === null && publicDatasetsEnabled() && tilerEnabled() && signedOutCreatesPerHour() > 0;
}

export function isNoIndexDataset(existing: ScreenRow | null): boolean {
  return publicDatasetsEnabled() && existing !== null && datasetScreen(existing) === "empty";
}
