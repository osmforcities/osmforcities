import { useCallback } from "react";
import type { Dataset } from "@/schemas/dataset";
import { filenameFromDisposition } from "@/lib/attachment-filename";

export function useDatasetDownload() {
  const downloadDataset = useCallback(async (dataset: Dataset) => {
    if (!dataset.hasGeojson) return;

    const defaultFilename = `${dataset.template.name}-${dataset.cityName}.geojson`;

    const response = await fetch(`/api/datasets/${dataset.id}/export`).catch(
      () => null
    );
    const blob = response?.ok ? await response.blob().catch(() => null) : null;
    if (!response || !blob) {
      console.error(`Export failed: ${response?.status ?? "network error"}`);
      return;
    }

    const filename =
      filenameFromDisposition(response.headers.get("Content-Disposition")) ??
      defaultFilename;

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  return { downloadDataset };
}
