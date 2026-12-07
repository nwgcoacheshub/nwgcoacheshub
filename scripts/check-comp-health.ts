// npm run check:health — table-driven checks for lib/competitions/health.ts and
// money.ts (plan §2.5). Prints PASS/FAIL per case and exits non-zero on any
// failure. No test runner: run with tsx, which honours the @/ paths.

import type { Capabilities } from "@/lib/capabilities";
import type { EntryFacts } from "@/lib/competitions/entries";
import {
  collectBy,
  displayStage,
  health,
  isLate,
  isReadyForPo,
  isWaitingOnViewer,
  missingInfo,
  nextDeadline,
  poDueBy,
  removalDueDate,
  waitingOn,
  workingDaysAfter,
  type HealthLevel,
} from "@/lib/competitions/health";
import { entryTotals, gbp, parentPricePence, parsePoundsToPence, penceToPounds } from "@/lib/competitions/money";

type Gymnast = EntryFacts["gymnasts"][number];

const DONE: Gymnast = { feeLevelSet: true, withdrawn: false, debtAdded: true, paid: true, markedPaidBars: true };
const UNPAID: Gymnast = { ...DONE, paid: false, markedPaidBars: false };

// Base entry: competition Sat 5 Dec 2026, entry deadline Tue 1 Dec, so
// po_due_by = collect_by = Tue 3 Nov (the mockups' example).
function facts(over: Partial<EntryFacts> = {}): EntryFacts {
  return {
    status: "draft",
    eventStartDate: "2026-12-05",
    eventEndDate: "2026-12-05",
    entryDeadline: "2026-12-01",
    paymentDeadline: null,
    lateNoticeAcknowledged: false,
    pricingConfirmed: true,
    poRequestedDate: null,
    organiserPaid: false,
    enteredDate: null,
    judgesRequired: 0,
    feeLevelCount: 1,
    gymnasts: [DONE],
    coaches: 1,
    judges: [],
    dataRemoved: false,
    ...over,
  };
}

let passed = 0;
let failed = 0;

function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name}\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`);
  }
}

/** Level of the reason whose text contains `fragment`, or null if none does. */
function reasonLevel(f: EntryFacts, today: string, fragment: string): string | null {
  return health(f, today).reasons.find((r) => !r.info && r.text.includes(fragment))?.level ?? null;
}

function level(f: EntryFacts, today: string): HealthLevel {
  return health(f, today).level;
}

// --- Derived dates ---------------------------------------------------------

check("poDueBy = entry deadline − 28", poDueBy(facts()), "2026-11-03");
check("collectBy = poDueBy (Q3)", collectBy(facts()), "2026-11-03");
check("poDueBy null without an entry deadline", poDueBy(facts({ entryDeadline: null })), null);
check("isLate on po_due_by: no", isLate(facts(), "2026-11-03"), false);
check("isLate day after po_due_by: yes", isLate(facts(), "2026-11-04"), true);

// --- H1: sign-off not given (draft / awaiting_signoff) ---------------------

const h1 = facts({ status: "awaiting_signoff" });
check("H1 day before amber window (26 Oct): green", level(h1, "2026-10-26"), "green");
check("H1 amber window opens (27 Oct): amber", level(h1, "2026-10-27"), "amber");
check("H1 day after amber opens (28 Oct): amber", level(h1, "2026-10-28"), "amber");
check("H1 on po_due_by (3 Nov): amber", level(h1, "2026-11-03"), "amber");
check("H1 day after po_due_by (4 Nov): red", level(h1, "2026-11-04"), "red");
check("H1 two days after (5 Nov): red", level(h1, "2026-11-05"), "red");
check("H1 draft, day after po_due_by: red", level(facts(), "2026-11-04"), "red");
check(
  "H1 late notice acknowledged (Q2b): amber, never red",
  level(facts({ status: "awaiting_signoff", lateNoticeAcknowledged: true }), "2026-11-20"),
  "amber"
);
check(
  "Late-notice note is informational only",
  health(h1, "2026-11-04").reasons.filter((r) => r.info).map((r) => r.text),
  ["Late notice"]
);

// --- H2: PO request not sent (collecting) ----------------------------------

const h2 = facts({ status: "collecting" }); // every gymnast done, so H3 is quiet
check("H2 26 Oct: green", level(h2, "2026-10-26"), "green");
check("H2 27 Oct: amber", level(h2, "2026-10-27"), "amber");
check("H2 3 Nov: amber", level(h2, "2026-11-03"), "amber");
check("H2 4 Nov: red", level(h2, "2026-11-04"), "red");
check(
  "H2 late notice acknowledged: amber, never red",
  level(facts({ status: "collecting", lateNoticeAcknowledged: true }), "2026-11-25"),
  "amber"
);

// --- H3: parents not all paid (collecting) ---------------------------------

const h3 = facts({ status: "collecting", lateNoticeAcknowledged: true, gymnasts: [DONE, UNPAID] });
check("H3 26 Oct: no unpaid reason", reasonLevel(h3, "2026-10-26", "unpaid"), null);
check("H3 27 Oct: amber", reasonLevel(h3, "2026-10-27", "unpaid"), "amber");
check("H3 3 Nov: amber", reasonLevel(h3, "2026-11-03", "unpaid"), "amber");
check("H3 4 Nov: red (not capped by the late notice)", reasonLevel(h3, "2026-11-04", "unpaid"), "red");
check("H3 4 Nov overall: red although H2 is capped", level(h3, "2026-11-04"), "red");
check(
  "H3 reason text",
  reasonLevel(facts({ status: "collecting", gymnasts: [UNPAID, UNPAID, DONE] }), "2026-11-04", "2 of 3 gymnasts unpaid — collect-by date 3 Nov has passed"),
  "red"
);

// --- H4: no PO number (po_request_sent) ------------------------------------

const h4 = facts({ status: "po_request_sent", poRequestedDate: "2026-11-02", entryDeadline: "2026-12-31" });
check("H4 2 working days (Wed 4 Nov): green", level(h4, "2026-11-04"), "green");
check("H4 3 working days (Thu 5 Nov): amber", level(h4, "2026-11-05"), "amber");
check("H4 4 working days (Fri 6 Nov): amber", level(h4, "2026-11-06"), "amber");
check("H4 weekend doesn't count (Sun 8 Nov): amber", level(h4, "2026-11-08"), "amber");
check("H4 5 working days (Mon 9 Nov): red", level(h4, "2026-11-09"), "red");
check("Working days: Mon 2 Nov → Mon 9 Nov = 5 (overview mockup)", workingDaysAfter("2026-11-02", "2026-11-09"), 5);
check("Working days: Wed 11 Nov → Tue 17 Nov = 4 (entry mockup)", workingDaysAfter("2026-11-11", "2026-11-17"), 4);
check("Working days: Fri 6 Nov → Mon 9 Nov = 1", workingDaysAfter("2026-11-06", "2026-11-09"), 1);
check("Working days: Fri 6 Nov → Tue 10 Nov = 2", workingDaysAfter("2026-11-06", "2026-11-10"), 2);
check("Working days: same day = 0", workingDaysAfter("2026-11-06", "2026-11-06"), 0);

// --- H5: not entered with the organiser ------------------------------------

const h5 = facts({ status: "po_received" });
check("H5 23 Nov: green", level(h5, "2026-11-23"), "green");
check("H5 24 Nov: amber", level(h5, "2026-11-24"), "amber");
check("H5 on the entry deadline (1 Dec): amber", level(h5, "2026-12-01"), "amber");
check("H5 2 Dec: red", level(h5, "2026-12-02"), "red");
check(
  "H5 still red with the late notice acknowledged",
  level(facts({ status: "po_received", lateNoticeAcknowledged: true }), "2026-12-02"),
  "red"
);

// --- H6: organiser not paid ------------------------------------------------

const h6 = facts({ status: "entered", paymentDeadline: "2026-11-20" });
check("H6 12 Nov: green", level(h6, "2026-11-12"), "green");
check("H6 13 Nov: amber", level(h6, "2026-11-13"), "amber");
check("H6 20 Nov: amber", level(h6, "2026-11-20"), "amber");
check("H6 21 Nov: red", level(h6, "2026-11-21"), "red");
check("H6 organiser paid: green", level({ ...h6, organiserPaid: true }, "2026-11-21"), "green");
check("H6 no payment deadline: doesn't fire", level({ ...h6, paymentDeadline: null }, "2026-11-21"), "green");

// --- H7: judges short (competition Sat 5 Dec) ------------------------------

const h7 = facts({ status: "collecting", entryDeadline: null, judgesRequired: 1 });
check("H7 22 days to go (13 Nov): green", level(h7, "2026-11-13"), "green");
check("H7 21 days to go (14 Nov): amber", level(h7, "2026-11-14"), "amber");
check("H7 15 days to go (20 Nov): amber", level(h7, "2026-11-20"), "amber");
check("H7 14 days to go (21 Nov): red", level(h7, "2026-11-21"), "red");
check("H7 judges found: green", level({ ...h7, judges: [{ approved: true }] }, "2026-11-21"), "green");

// --- H8: judge pending approval --------------------------------------------

const h8 = facts({ status: "collecting", entryDeadline: null, judgesRequired: 1, judges: [{ approved: false }] });
check("H8 22 days to go: green", level(h8, "2026-11-13"), "green");
check("H8 21 days to go: amber (Q2a)", level(h8, "2026-11-14"), "amber");
check("H8 15 days to go: amber", level(h8, "2026-11-20"), "amber");
check("H8 14 days to go: red", level(h8, "2026-11-21"), "red");
check("H8 approved: green", level({ ...h8, judges: [{ approved: true }] }, "2026-11-21"), "green");

// --- H9: finished, not completed -------------------------------------------

const h9 = facts({ status: "entered", eventStartDate: "2026-11-07", eventEndDate: "2026-11-07", entryDeadline: "2026-10-20" });
check("H9 on the end date (7 Nov): green", level(h9, "2026-11-07"), "green");
check("H9 day after (8 Nov): amber", level(h9, "2026-11-08"), "amber");
check("H9 reason text", health(h9, "2026-11-09").reasons.map((r) => r.text), ["Competition finished — mark completed"]);

// --- Finished stages -------------------------------------------------------

for (const status of ["completed", "declined", "withdrawn"] as const) {
  check(`${status}: grey`, level(facts({ status }), "2026-12-20"), "grey");
}
check("Missing info never changes the colour", level(facts({ gymnasts: [], feeLevelCount: 0, coaches: 0 }), "2026-10-01"), "green");

// --- Ready for PO ----------------------------------------------------------

check("Ready: 0 gymnasts → no", isReadyForPo(facts({ status: "collecting", gymnasts: [] })), false);
check(
  "Ready: 1 withdrawn gymnast only → no",
  isReadyForPo(facts({ status: "collecting", gymnasts: [{ ...DONE, withdrawn: true }] })),
  false
);
check(
  "Ready: mixed ticks → no",
  isReadyForPo(facts({ status: "collecting", gymnasts: [DONE, { ...DONE, markedPaidBars: false }] })),
  false
);
check(
  "Ready: all done, withdrawn one unpaid → yes",
  isReadyForPo(facts({ status: "collecting", gymnasts: [DONE, { ...UNPAID, withdrawn: true }] })),
  true
);
check("Ready: only while collecting", isReadyForPo(facts({ status: "awaiting_signoff" })), false);
check("displayStage ready", displayStage(facts({ status: "collecting" })), "ready");

// --- Waiting on ------------------------------------------------------------

check("Waiting: awaiting_signoff → hog", waitingOn(facts({ status: "awaiting_signoff" })).party, "hog");
check("Waiting: po_request_sent → finance", waitingOn(facts({ status: "po_request_sent" })).party, "finance");
check("Waiting: ready → coordinator", waitingOn(facts({ status: "collecting" })).party, "coordinator");
check(
  "Waiting: entered, judge pending → judge_approver",
  waitingOn(facts({ status: "entered", judges: [{ approved: false }] })).party,
  "judge_approver"
);
check("Waiting: entered, no pending judge → none", waitingOn(facts({ status: "entered" })).party, "none");
check("Waiting: declined → none", waitingOn(facts({ status: "declined" })).party, "none");

// --- "You": the next action is the viewer's --------------------------------
//
// Capabilities as my_capabilities() returns them for each title (names only;
// the matrix itself lives in the database).

const coach: Capabilities = { caps: new Set(["edit_comp_entries"]), ownSiteId: "leeds" };
const chc: Capabilities = { caps: new Set(["edit_comp_entries", "confirm_comp_pricing"]), ownSiteId: "leeds" };
const FULL = ["view_all_sites", "all_sites_scope", "edit_comp_entries"] as const;
const hogHeadOffice: Capabilities = {
  caps: new Set([...FULL, "sign_off_competitions", "approve_judges", "confirm_comp_pricing"]),
  ownSiteId: null,
};
const hogAtLeeds: Capabilities = { ...hogHeadOffice, ownSiteId: "leeds" };
const rgm: Capabilities = { caps: new Set([...FULL, "approve_judges"]), ownSiteId: null };

const signoff = facts({ status: "awaiting_signoff" }); // prices confirmed
const coord = facts({ status: "collecting", gymnasts: [UNPAID] }); // Co-ordinator, prices confirmed
const unpriced = facts({ status: "collecting", gymnasts: [UNPAID], pricingConfirmed: false });
const judgePending = facts({ status: "entered", judges: [{ approved: false }] });
const finance = facts({ status: "po_request_sent" });

const you: [string, EntryFacts, Capabilities, string, boolean][] = [
  // (a) sign-off
  ["HOG (Head Office), sign-off", signoff, hogHeadOffice, "burnley", true],
  ["HOG (at Leeds), sign-off at Burnley", signoff, hogAtLeeds, "burnley", true],
  ["RGM, sign-off", signoff, rgm, "burnley", false],
  ["Coach, own site's sign-off", signoff, coach, "leeds", false],
  // (d) co-ordinator steps: own site only
  ["Coach, own site co-ordinator", coord, coach, "leeds", true],
  ["Coach, other site co-ordinator", coord, coach, "burnley", false],
  ["HOG (Head Office), co-ordinator", coord, hogHeadOffice, "leeds", false],
  ["HOG (at Leeds), Leeds co-ordinator", coord, hogAtLeeds, "leeds", true],
  ["HOG (at Leeds), Burnley co-ordinator", coord, hogAtLeeds, "burnley", false],
  ["RGM (Head Office), co-ordinator", coord, rgm, "leeds", false],
  ["Coach, own site draft", facts(), coach, "leeds", true],
  // (b) confirm prices: from awaiting_signoff onward, at a site the viewer can confirm for
  ["HOG (Head Office), prices to confirm", unpriced, hogHeadOffice, "burnley", true],
  ["RGM, prices to confirm", unpriced, rgm, "burnley", false],
  ["CHC, own site prices to confirm", unpriced, chc, "leeds", true],
  ["CHC, other site prices to confirm", unpriced, chc, "burnley", false],
  ["HOG (Head Office), unpriced draft", facts({ pricingConfirmed: false }), hogHeadOffice, "burnley", false],
  // (c) judge approval
  ["RGM, judge pending", judgePending, rgm, "burnley", true],
  ["HOG (Head Office), judge pending", judgePending, hogHeadOffice, "burnley", true],
  ["Coach, own site judge pending", judgePending, coach, "leeds", false],
  ["RGM, judge pending while collecting", { ...coord, judges: [{ approved: false }] }, rgm, "burnley", true],
  // Finance and finished entries are never "You"
  ["Coach, own site PO requested (Finance)", finance, coach, "leeds", false],
  ["HOG (Head Office), PO requested (Finance)", finance, hogHeadOffice, "leeds", false],
  ["HOG (Head Office), completed", facts({ status: "completed", pricingConfirmed: false }), hogHeadOffice, "leeds", false],
];
for (const [name, f, c, site, expected] of you) {
  check(`You: ${name}`, isWaitingOnViewer(f, c, site), expected);
}

// --- Missing info ----------------------------------------------------------

check(
  "Missing: empty draft",
  missingInfo(facts({ entryDeadline: null, feeLevelCount: 0, gymnasts: [], pricingConfirmed: false, coaches: 0, judgesRequired: 0 })),
  ["No entry deadline", "No fee levels", "No gymnasts", "Parent prices not confirmed", "No coaches"]
);
check(
  "Missing: fee level + debt + not marked (collecting)",
  missingInfo(
    facts({
      status: "collecting",
      gymnasts: [
        { ...UNPAID, feeLevelSet: false, debtAdded: false },
        { ...DONE, markedPaidBars: false },
        { ...UNPAID, withdrawn: true, feeLevelSet: false, debtAdded: false },
      ],
    })
  ),
  ["Fee level not set for 1 gymnast", "Debt not added on BARS for 1", "1 paid but not marked paid on BARS"]
);
check("Missing: debt not counted before collecting", missingInfo(facts({ gymnasts: [{ ...DONE, debtAdded: false }] })), []);
check("Missing: none once finished", missingInfo(facts({ status: "completed", gymnasts: [] })), []);

// --- Next deadline ---------------------------------------------------------

check("Next: draft before po_due_by → PO due", nextDeadline(facts(), "2026-10-30")?.label, "PO due");
check("Next: draft after po_due_by → Entry deadline", nextDeadline(facts(), "2026-11-09")?.label, "Entry deadline");
check("Next: collecting not ready → Collect by", nextDeadline(facts({ status: "collecting", gymnasts: [UNPAID] }), "2026-10-01")?.label, "Collect by");
check("Next: entered after end → Complete, amber", nextDeadline(h9, "2026-11-09"), {
  label: "Complete",
  date: "2026-11-07",
  tone: "amber",
  relative: "mark completed",
});
check("Next: finished → none", nextDeadline(facts({ status: "completed" }), "2026-10-01"), null);

// --- Removal date ----------------------------------------------------------

check("Removal: 29 Feb 2028 + 12 months = 28 Feb 2029", removalDueDate("2028-02-29"), "2029-02-28");
check("Removal: 5 Dec 2026 + 12 months = 5 Dec 2027", removalDueDate("2026-12-05"), "2027-12-05");
check("Removal: 31 Dec 2026 + 12 months = 31 Dec 2027", removalDueDate("2026-12-31"), "2027-12-31");

// --- Money -----------------------------------------------------------------

check("Uplift: £24 × 1.2 = £28.80", parentPricePence(2400, 20), 2880);
check("Uplift: £19.99 × 1.175 = £23.49 (2348.825p → 2349)", parentPricePence(1999, 17.5), 2349);
check("Uplift: 0%", parentPricePence(1999, 0), 1999);
check("gbp(2880)", gbp(2880), "£28.80");
check("gbp(123456)", gbp(123456), "£1,234.56");
check(
  "Entry totals: extras not uplifted, withdrawn excluded",
  entryTotals(
    [
      { withdrawn: false, feePence: 2400, extrasPence: [500], paid: true, amountPaidPence: 2780, creditUsedPence: 600 },
      { withdrawn: false, feePence: 2400, extrasPence: [], paid: false, amountPaidPence: 0, creditUsedPence: 0 },
      { withdrawn: true, feePence: 2400, extrasPence: [], paid: false, amountPaidPence: 0, creditUsedPence: 0 },
    ],
    20
  ),
  { expectedPence: 2880 + 500 + 2880, collectedPence: 2780, creditUsedPence: 600, organiserFeesPence: 4800, netPence: 6260 - 4800 }
);

check("Parse: \"24\" → 2400", parsePoundsToPence("24"), 2400);
check("Parse: \"£22.8\" → 2280", parsePoundsToPence("£22.8"), 2280);
check("Parse: \"19.99\" → 1999", parsePoundsToPence("19.99"), 1999);
check("Parse: rejects \"-5\", \"1.234\", \"\"", [parsePoundsToPence("-5"), parsePoundsToPence("1.234"), parsePoundsToPence("")], [null, null, null]);
check("penceToPounds(2880)", penceToPounds(2880), "28.80");
check("penceToPounds(5)", penceToPounds(5), "0.05");

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
