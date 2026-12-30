import type { Dataset } from "@/schemas/dataset";
import { parseAreaBounds } from "@/lib/utils";

export const ODBL_URL = "https://opendatacommons.org/licenses/odbl/1-0/";
export const OSM_SOURCE = { name: "OpenStreetMap", url: "https://www.openstreetmap.org/" };

type DatasetStructuredDataInput = {
  dataset: Dataset;
  name: string;
  description: string;
  url: string;
  locale: string;
  areaName: string;
};

/** schema.org Dataset for a dataset page that shows data, from stored fields only. */
export function datasetStructuredData({
  dataset,
  name,
  description,
  url,
  locale,
  areaName,
}: DatasetStructuredDataInput) {
  const bounds = parseAreaBounds(dataset.area);
  const lastUpdate = dataset.stats?.mostRecentElement ?? dataset.lastChecked;

  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name,
    description,
    url,
    inLanguage: locale,
    license: ODBL_URL,
    creator: { "@type": "Organization", name: "OpenStreetMap contributors" },
    isBasedOn: { "@type": "CreativeWork", ...OSM_SOURCE },
    spatialCoverage: {
      "@type": "Place",
      name: areaName,
      ...(bounds && {
        geo: {
          "@type": "GeoShape",
          // schema.org box order: south west north east
          box: `${bounds[1]} ${bounds[0]} ${bounds[3]} ${bounds[2]}`,
        },
      }),
    },
    ...(lastUpdate && { dateModified: lastUpdate.toISOString() }),
    size: {
      "@type": "QuantitativeValue",
      value: dataset.dataCount,
      unitText: "features",
    },
  };
}
