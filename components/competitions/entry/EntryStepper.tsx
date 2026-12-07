import { STEPS } from "@/lib/competitions/health";
import { cardClass } from "./styles";

export type StepWho = { name: string | null; date: string } | null;

// What each step means, shown until it's done (the mockup's second line).
const STEP_HINTS = ["Created", "HOG", "Parents pay", "Email Finance", "PO number", "With organiser", ""];

/**
 * The 7-step stepper. `current` is stepIndex() from health.ts (null for a
 * withdrawn entry: no step is current). `who` gives "Name · date" under a
 * done step, where the database stores one.
 */
export default function EntryStepper({
  current,
  allDone,
  who,
}: {
  current: number | null;
  /** Completed: every step shows as done. */
  allDone: boolean;
  who: StepWho[];
}) {
  return (
    <div className={cardClass}>
      <div className="flex overflow-x-auto px-4 py-3.5">
        {STEPS.map((label, i) => {
          const done = allDone || (current !== null && i < current);
          const cur = !allDone && current === i;
          const w = who[i];
          return (
            <div
              key={label}
              className={`relative min-w-[110px] flex-1 pt-[22px] text-center text-[11.5px] ${
                done ? "text-slate" : cur ? "font-bold text-ink" : "text-slate-light"
              }`}
            >
              <span
                className={`absolute top-2 h-0.5 ${i === 0 ? "left-1/2" : "left-0"} ${
                  i === STEPS.length - 1 ? "right-1/2" : "right-0"
                } ${done ? "bg-status-green" : "bg-line"}`}
              />
              <i
                className={`absolute left-1/2 top-px h-4 w-4 -translate-x-1/2 rounded-full border-2 text-center text-[10px] not-italic leading-3 text-white ${
                  done
                    ? "border-status-green bg-status-green"
                    : cur
                      ? "border-orange bg-orange shadow-[0_0_0_4px_var(--color-orange-pale)]"
                      : "border-line bg-white"
                }`}
              >
                {done ? "✓" : ""}
              </i>
              <div>{label}</div>
              <div className="text-[10.5px] font-normal text-slate-light">
                {done && w ? [w.name, w.date].filter(Boolean).join(" · ") : STEP_HINTS[i]}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
