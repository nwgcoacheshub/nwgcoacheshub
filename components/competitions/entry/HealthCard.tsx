import type { Health } from "@/lib/competitions/health";
import HealthDot from "@/components/competitions/entries/HealthDot";
import { cardBodyClass, cardClass, cardHeadClass } from "./styles";

const toneClass = { red: "text-[#a02a1c]", amber: "text-[#B07C0C]" } as const;

/** Health reasons and missing info, exactly as health.ts gives them. */
export default function HealthCard({ health, missing }: { health: Health; missing: string[] }) {
  return (
    <div className={cardClass}>
      <div className={cardHeadClass}>
        Health <HealthDot level={health.level} />
      </div>
      <div className={cardBodyClass}>
        {health.reasons.length === 0 && missing.length === 0 ? (
          <p className="text-[12.5px] text-slate">
            {health.level === "grey" ? "Finished — nothing outstanding." : "On track — nothing outstanding."}
          </p>
        ) : (
          <ul className="m-0 list-disc pl-4 text-[12.5px]">
            {health.reasons.map((r) => (
              <li key={r.text} className={`my-[3px] ${toneClass[r.level]}`}>
                {r.text}
              </li>
            ))}
            {missing.map((m) => (
              <li key={m} className="my-[3px] text-[#B07C0C]">
                ⚠ Missing: {m}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
