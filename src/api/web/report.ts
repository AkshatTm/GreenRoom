import {
  allChecklistItems,
  defaultChecklists,
  defaultTechniques,
  itemIdsForPass,
  passOrder,
  type PassId,
  type PillarId,
} from "@/lib/config";
import { manualPillarPct, mergeRatings } from "@/lib/scoring";
import { formatClock } from "@/lib/timer";
import type { SessionDetail } from "../types";

export type ReportInput = {
  session: SessionDetail;
  repeatOfSessionNumber: number | null;
  topicBank: { cycle: number; done: number; total: number };
  trend: Array<Record<PillarId, number | null>>;
  appVersion: string;
};

export const TRANSCRIPT_NOTICE =
  "Transcript and speech metrics are available in the Green Room desktop app.";

const passHeadings: Record<PassId, string> = {
  audio: "🎧 Pass 1 — Audio only",
  video: "🎥 Pass 2 — Video only",
  both: "🎬 Pass 3 — Both",
};

const text = (value: string | null | undefined) => value?.trim() || "n/a";
const clockMs = (ms: number | null) => (ms === null ? "n/a" : formatClock(Math.round(ms / 1000)));
const clockOrNone = (seconds: number) => (seconds === 0 ? "No timer" : formatClock(seconds));
const titleCase = (word: string) => word[0].toUpperCase() + word.slice(1);

export function renderReport(input: ReportInput): string {
  const { session: s, topicBank, trend } = input;
  const review = (pass: PassId) => s.reviews.find((r) => r.pass === pass);
  const complete = s.reviews.length === passOrder.length;
  const ratings = mergeRatings(s.reviews.map((r) => r.ratings));
  const items = allChecklistItems();
  const pillars = defaultChecklists.pillars.map((pillar) => {
    const own = items.filter((i) => i.pillar === pillar.id);
    return {
      ...pillar,
      count: own.length,
      raw: complete ? own.reduce((sum, i) => sum + (ratings[i.id] ?? 0), 0) : null,
      pct: complete ? manualPillarPct(ratings, defaultChecklists, pillar.id) : null,
    };
  });
  const zeros = items.filter((i) => ratings[i.id] === 0);
  const ones = items.filter((i) => ratings[i.id] === 1).slice(0, 5);
  const lowest = !complete
    ? "n/a"
    : (zeros.length ? zeros : ones).map((i) => `${i.id} ${i.label}`).join(", ") || "none";

  const passSections = passOrder.map((pass) => {
    const saved = review(pass);
    const definition = defaultChecklists.passes.find((p) => p.pass === pass)!;
    const rows = itemIdsForPass(pass).map((id) => {
      const item = definition.items.find((i) => i.id === id)!;
      const rating = saved?.ratings[id];
      const label = rating === undefined ? "n/a" : `${["Missing", "Partly", "Strong"][rating]} (${rating})`;
      return `| ${id} | ${titleCase(item.pillar)} | ${item.label} | ${label} |`;
    });
    const flags = definition.red_flags
      .filter((f) => f.auto === null && saved?.redFlags.includes(f.id))
      .map((f) => `${f.id} ${f.label}`);
    const automatic = definition.red_flags.some((f) => f.auto !== null)
      ? "\nAutomatic: n/a (needs a transcript)"
      : "";
    const notes = definition.notes.map(
      (key) => `- ${titleCase(key)} notes: ${saved?.notesByPillar[key]?.trim() || "none"}`,
    );
    return `### ${passHeadings[pass]} (pass score ${saved?.selfScore ?? "n/a"}/100)
| ID | Pillar | Item | Rating |
|---|---|---|---|
${rows.join("\n")}

Red flags: ${flags.join("; ") || "none"}${automatic}
${notes.join("\n")}`;
  });

  const recommended = defaultTechniques.categories.find((c) => c.category === s.topicCategory);
  const source =
    s.topicSource === "repeat" && input.repeatOfSessionNumber !== null
      ? `Repeat of session #${input.repeatOfSessionNumber}`
      : titleCase(s.topicSource);
  const hasFocus = Boolean(s.previousFocus?.trim());
  const marksNote = s.marksInvalid ? " (marks out of order)" : "";

  const evaluator = {
    schema_version: 1,
    app_version: input.appVersion,
    scheme_version: s.schemeVersion,
    session_number: s.sessionNumber,
    date: s.localDate,
    topic_id: s.topicId,
    topic: s.topic,
    category: s.topicCategory,
    topic_source: s.topicSource,
    repeat_of_session_number: input.repeatOfSessionNumber,
    topic_cycle: s.topicCycle,
    research_seconds: s.researchSeconds,
    target_seconds: s.targetSeconds,
    technique: {
      plan_line: s.planLine,
      planned: s.plannedTechniques,
      stance: s.stance,
      recommended: {
        opening: recommended?.opening ?? null,
        body_primary: recommended?.body_primary ?? null,
        body_secondary: recommended?.body_secondary ?? null,
        points: recommended?.points ?? null,
      },
    },
    items: { manual: Object.fromEntries(items.map((i) => [i.id, ratings[i.id] ?? null])) },
    pass_scores: Object.fromEntries(passOrder.map((p) => [p, review(p)?.selfScore ?? null])),
    red_flags: [...new Set(s.reviews.flatMap((r) => r.redFlags))].sort(),
    manual_pct: Object.fromEntries(pillars.map((p) => [p.id, p.pct])),
    metrics: {
      wpm: null,
      um_uh_per_min: null,
      real_crutch_per_min: null,
      candidate_crutch_per_min_raw: null,
      repeats_false_starts_per_min: null,
      long_pauses: null,
      pauses_over_3s: null,
      speaking_seconds: null,
      intro_seconds: null,
      conclusion_seconds: null,
      marks_invalid: s.marksInvalid,
    },
    bands: { pace: null, um_uh: null, repeats_false_starts: null, long_pauses: null },
    timekeeper: { duration: null, intro: null, conclusion: null, total: null },
    previous_focus: {
      text: hasFocus ? s.previousFocus!.trim() : null,
      item_ids: hasFocus ? s.previousFocusItemIds : null,
      done: hasFocus && s.focusDone !== "skipped" ? s.focusDone : null,
      note: hasFocus ? s.focusNote?.trim() || null : null,
    },
  };

  const pillarTrend = (id: PillarId) =>
    trend
      .flatMap((t) => (t[id] === null ? [] : [`${t[id].toFixed(1)}%`]))
      .join(" → ") || "n/a";

  return `# Green Room Session Report — ${s.localDate} — Session #${s.sessionNumber}

## Setup
- Mode: Solo speech
- Topic: ${text(s.topic)}
- Topic ID: ${text(s.topicId)} | Category: ${s.topicCategory} | Source: ${source}
- Topic bank: cycle ${s.topicCycle ?? topicBank.cycle}, ${topicBank.done}/${topicBank.total} done | Skips used: ${s.topicSkips}
- Research: ${clockOrNone(s.researchSeconds)} | Target: ${clockOrNone(s.targetSeconds)} | Recording length: ${clockMs(s.recordingDurationMs)}
- Marking scheme: v${s.schemeVersion} | App: ${input.appVersion} (web)

## Technique plan
- Plan line: ${text(s.planLine)}
- Planned techniques: ${s.plannedTechniques.join(", ") || "n/a"}
- Stance: ${text(s.stance)}
- Recommended for ${s.topicCategory}: Opening ${recommended?.opening ?? "n/a"} · Body ${recommended?.body_primary ?? "n/a"}, then ${recommended?.body_secondary ?? "n/a"} · Points ${recommended?.points ?? "n/a"}
- Category note: ${recommended?.note ?? "n/a"}

## Research notes
${text(s.researchNotes)}

## Self-review (0 Missing · 1 Partly · 2 Strong)

${passSections.join("\n\n")}

## Manual pillar summary
| Pillar | Items | Raw | Manual % |
|---|---|---|---|
${pillars.map((p) => `| ${p.icon} ${p.label} | ${p.count} | ${p.raw ?? "n/a"}/${p.count * 2} | ${p.pct === null ? "n/a" : `${p.pct.toFixed(1)}%`} |`).join("\n")}

Lowest-rated items: ${lowest}

## Timing (from your marks, measured from recording start)
- Intro ended: ${clockMs(s.introMarkMs)} | Conclusion started: ${clockMs(s.conclusionMarkMs)}${marksNote}

## Measured metrics and computed scores
Not measured. ${TRANSCRIPT_NOTICE}

## Trend (last 7 reviewed sessions, oldest → newest)
| Metric | Trend |
|---|---|
${defaultChecklists.pillars.map((p) => `| ${titleCase(p.id)} manual % | ${pillarTrend(p.id)} |`).join("\n")}

## Yesterday's focus
- Focus: ${text(s.previousFocus)}
- Target items: ${s.previousFocusItemIds.join(", ") || "n/a"}
- Worked on it: ${text(s.focusDone)} — ${text(s.focusNote)}

## Transcript
${TRANSCRIPT_NOTICE}

## Data for evaluator
\`\`\`json
${JSON.stringify(evaluator, null, 2)}
\`\`\`
`;
}
