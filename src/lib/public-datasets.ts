import { datasetScreen, type ScreenRow } from "@/lib/dataset-screen";
import { tilerEnabled } from "@/lib/tiler/client";
import { humanCheckSiteKey } from "@/lib/human-check";

export function publicDatasetsEnabled(): boolean {
  return process.env.PUBLIC_DATASETS === "true";
}

export function signedOutCreatesPerHour(): number {
  if (!humanCheckSiteKey()) return 0;
  const budget = Number.parseInt(process.env.ANON_DATASET_CREATE_PER_HOUR ?? "", 10);
  return Number.isNaN(budget) || budget < 0 ? 0 : budget;
}

export function showsDatasetSignedOut(existing: { isFeatured: boolean } | null): boolean {
  if (!existing) return false;
  return existing.isFeatured || publicDatasetsEnabled();
}

export function showsStatsSignedOut(
  existing: ScreenRow & { isFeatured: boolean; lastChecked: Date | null }
): boolean {
  if (!existing.lastChecked || !showsDatasetSignedOut(existing)) return false;
  const screen = datasetScreen(existing);
  return screen === "map" || screen === "empty";
}

export function createsDatasetSignedOut(existing: object | null): boolean {
  return existing === null && publicDatasetsEnabled() && tilerEnabled() && signedOutCreatesPerHour() > 0;
}

export function isNoIndexDataset(existing: ScreenRow | null): boolean {
  return publicDatasetsEnabled() && existing !== null && datasetScreen(existing) === "empty";
}
