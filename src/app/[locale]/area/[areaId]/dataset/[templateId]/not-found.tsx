"use client";

import { useParams } from "next/navigation";
import { AreaNotFoundError, TemplateNotFoundError } from "@/components/ui/dataset-error-states";

export default function DatasetNotFound() {
  const { areaId, templateId } = useParams<{ areaId: string; templateId: string }>();
  return Number.parseInt(areaId, 10) > 0 ? (
    <TemplateNotFoundError templateId={decodeURIComponent(templateId)} />
  ) : (
    <AreaNotFoundError areaId={decodeURIComponent(areaId)} />
  );
}
