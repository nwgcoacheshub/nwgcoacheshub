import { STAGE_LABELS, type DisplayStage } from "@/lib/competitions/health";

/**
 * An entry's stage. Awaiting sign-off is the one "hot" stage, in red tint, as
 * in the mockups; every other stage is neutral grey.
 */
export default function StagePill({ stage }: { stage: DisplayStage }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-[9px] py-[3px] text-[11px] font-bold ${
        stage === "awaiting_signoff" ? "bg-[#fdecea] text-[#a02a1c]" : "bg-[#EEF0F2] text-slate"
      }`}
    >
      {STAGE_LABELS[stage]}
    </span>
  );
}
