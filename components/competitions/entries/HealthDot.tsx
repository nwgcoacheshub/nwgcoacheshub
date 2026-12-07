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

/** An entry's health as a coloured dot (lib/competitions/health.ts). */
export default function HealthDot({ level, className = "" }: { level: HealthLevel; className?: string }) {
  return (
    <span
      role="img"
      aria-label={LABEL[level]}
      title={LABEL[level]}
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${DOT[level]} ${className}`}
    />
  );
}
