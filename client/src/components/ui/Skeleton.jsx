import PropTypes from "prop-types";

// A placeholder block for a panel whose data is still loading (overhaul slice 40).
//
//   <Skeleton className="h-4 w-2/3" />   one block, sized by the caller
//   <Skeleton lines={3} />               a paragraph's worth of lines
//
// Decorative (aria-hidden): the panel itself says it is loading. The pulse sits
// behind motion-safe, so reduced motion gets a still block.
const BLOCK = "block rounded-md bg-[var(--surface-active)] motion-safe:animate-pulse";

export default function Skeleton({ lines = 0, className = "" }) {
  if (lines > 0) {
    return (
      <div className="space-y-2" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <span
            key={i}
            data-skeleton
            aria-hidden="true"
            className={`${BLOCK} h-3 ${i === lines - 1 ? "w-2/3" : "w-full"} ${className}`}
          />
        ))}
      </div>
    );
  }
  return <span data-skeleton aria-hidden="true" className={`${BLOCK} ${className || "h-4 w-full"}`} />;
}

Skeleton.propTypes = {
  lines: PropTypes.number,
  className: PropTypes.string,
};
