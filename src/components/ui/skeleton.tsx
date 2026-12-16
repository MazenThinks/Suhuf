/** Quiet loading placeholder: still lines in --paper-sunken, no spinner, no shimmer. */
export function SkeletonLines({
  label,
  widths = ['100%', '94%', '97%', '62%'],
}: {
  label: string;
  widths?: string[];
}) {
  const lines = widths.map((width, n) => ({ id: `line-${n}`, width }));
  return (
    <div role="status" aria-label={label} className="space-y-3">
      {lines.map((line) => (
        <div
          key={line.id}
          className="h-4 rounded-control bg-paper-sunken"
          style={{ width: line.width }}
        />
      ))}
    </div>
  );
}
