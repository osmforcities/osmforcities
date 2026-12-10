import type { LegendCategory } from "@/lib/curated-themes";
import { PALETTES } from "@/lib/map-palettes";

export function CompactLegend({
  title,
  rows,
  onHighlight,
}: {
  title: string;
  rows: Pick<LegendCategory, "id" | "label" | "color" | "hollow">[];
  onHighlight?: (rowId: string | null) => void;
}) {
  return (
    <div className="bg-white/90 border rounded-lg px-2.5 py-1.5 shadow-sm">
      <span className="block text-xs font-medium text-gray-900 mb-1">
        {title}
      </span>
      <div className="space-y-0.5">
        {rows.map((row) => (
          <div
            key={row.id}
            onPointerEnter={() => onHighlight?.(row.id)}
            onPointerLeave={() => onHighlight?.(null)}
            className="flex items-center gap-1.5 text-xs"
          >
            <div
              className="w-2.5 h-2.5 rounded-sm border"
              style={
                row.hollow
                  ? {
                      borderColor: row.color,
                      backgroundColor: PALETTES.categorical.hollowFill,
                    }
                  : { backgroundColor: row.color }
              }
            />
            <bdi className="text-gray-700">{row.label}</bdi>
          </div>
        ))}
      </div>
    </div>
  );
}
