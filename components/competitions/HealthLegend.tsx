import type { HealthLevel } from "@/lib/competitions/health";
import HealthDot, { HEALTH_LABELS } from "./entries/HealthDot";

const LEVELS: HealthLevel[] = ["red", "amber", "green", "grey"];

/** The calendar's health key (the mockup's .legendhealth). */
export default function HealthLegend() {
  return (
    <div className="mx-0.5 mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate">
      {LEVELS.map((l) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <HealthDot level={l} small />
          {HEALTH_LABELS[l]}
        </span>
      ))}
      <span className="text-slate-light">
        · dot = that club&apos;s entry health, shown only for clubs whose entries you can see ·
        NWG-run competitions have no dot
      </span>
    </div>
  );
}
