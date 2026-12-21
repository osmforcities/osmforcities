"use client";

import { useParams } from "next/navigation";
import { parseAreaId } from "@/lib/area-route";
import { AreaNotFoundError, TemplateNotFoundError } from "@/components/ui/dataset-error-states";

export default function DatasetNotFound() {
  const { areaId, templateId } = useParams<{ areaId: string; templateId: string }>();
  return parseAreaId(areaId) !== null ? (
    <TemplateNotFoundError templateId={decodeURIComponent(templateId)} />
  ) : (
    <AreaNotFoundError areaId={decodeURIComponent(areaId)} />
  );
}
