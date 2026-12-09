import type { HealthLevel } from "@/lib/competitions/health";

// Red is the app's error red (RotaStatusChip, AddWeek); amber, green and grey
// are the status tokens. Full literal strings so Tailwind sees every class.
const DOT: Record<HealthLevel, string> = {
  red: "bg-[#a02a1c]",
  amber: "bg-status-amber",
  green: "bg-status-green",
  grey: "bg-status-grey",
};

const LABEL: Record<HealthLevel, string> = {
  red: "Overdue",
  amber: "Due soon",
  green: "On track",
  grey: "Done",
};

/**
 * An entry's health as a coloured dot (lib/competitions/health.ts). `small`
 * is the calendar's 8px dot; `title` replaces the hover text (the calendar
 * shows the stage there).
 */
export default function HealthDot({
  level,
  className = "",
  small = false,
  title,
}: {
  level: HealthLevel;
  className?: string;
  small?: boolean;
  title?: string;
}) {
  return (
    <span
      role="img"
      aria-label={LABEL[level]}
      title={title ?? LABEL[level]}
      className={`inline-block shrink-0 rounded-full ${small ? "h-2 w-2" : "h-2.5 w-2.5"} ${DOT[level]} ${className}`}
    />
  );
}

export { LABEL as HEALTH_LABELS };
