// Totals a set of run usages by stage and by issue. Pure, so it is tested.
import { emptyTokens, fmtTokens, fmtUsd, inputSeen, type RunUsage, type Tokens } from "./usage.js";

type Bucket = Tokens & { runs: number; usd: number };

export type Rollup = {
  runs: number;
  from: string | null;
  to: string | null;
  total: Bucket;
  byStage: Record<string, Bucket>;
  /** Each run's cost split evenly over the issues it names (explore takes a batch). */
  byIssue: Record<string, Bucket & { stages: string[] }>;
  /** Average over issues that have an implement run: what one built ticket cost. */
  perBuiltTicket: { tickets: number; avgUsd: number; avgTokensIn: number; avgTokensOut: number } | null;
};

const empty = (): Bucket => ({ ...emptyTokens(), runs: 0, usd: 0 });

const addTo = (b: Bucket, t: Tokens & { usd: number }, share = 1): void => {
  b.runs += share;
  b.calls += t.calls * share;
  b.input += t.input * share;
  b.cacheWrite5m += t.cacheWrite5m * share;
  b.cacheWrite1h += t.cacheWrite1h * share;
  b.cacheRead += t.cacheRead * share;
  b.output += t.output * share;
  b.usd += t.usd * share;
};

export const rollup = (runs: RunUsage[]): Rollup => {
  const total = empty();
  const byStage: Rollup["byStage"] = {};
  const byIssue: Rollup["byIssue"] = {};
  const dates = runs.map((r) => r.recordedAt).sort();

  for (const r of runs) {
    addTo(total, r.total);
    addTo((byStage[r.stage] ??= empty()), r.total);
    const share = r.issues.length ? 1 / r.issues.length : 0;
    for (const n of r.issues) {
      const b = (byIssue[String(n)] ??= { ...empty(), stages: [] });
      addTo(b, r.total, share);
      if (!b.stages.includes(r.stage)) b.stages.push(r.stage);
    }
  }

  const built = Object.values(byIssue).filter((b) => b.stages.includes("implement"));
  const avg = (f: (b: Bucket) => number) => built.reduce((s, b) => s + f(b), 0) / built.length;

  return {
    runs: runs.length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    total,
    byStage,
    byIssue,
    perBuiltTicket: built.length
      ? {
          tickets: built.length,
          avgUsd: avg((b) => b.usd),
          avgTokensIn: avg(inputSeen),
          avgTokensOut: avg((b) => b.output),
        }
      : null,
  };
};

const row = (label: string, b: Bucket): string =>
  `| ${label} | ${Number.isInteger(b.runs) ? b.runs : b.runs.toFixed(1)} | ${fmtTokens(Math.round(inputSeen(b)))} | ` +
  `${fmtTokens(Math.round(b.cacheRead))} | ${fmtTokens(Math.round(b.output))} | ${fmtUsd(b.usd)} |`;

export const rollupReport = (r: Rollup): string => {
  if (r.runs === 0) {
    return "No factory-usage artifacts yet. They appear after the next agent run.";
  }
  const head = "| | Runs | Tokens in | of which cache reads | Tokens out | API price |\n|---|---:|---:|---:|---:|---:|";
  const lines = [
    `Factory token usage: ${r.runs} agent runs, ${r.from?.slice(0, 10)} to ${r.to?.slice(0, 10)}`,
    "",
    "By stage",
    head,
    ...Object.entries(r.byStage)
      .sort(([, a], [, b]) => b.usd - a.usd)
      .map(([stage, b]) => row(stage, b)),
    row("**Total**", r.total),
    "",
    "By issue (a batch run's cost is split over its issues)",
    head,
    ...Object.entries(r.byIssue)
      .sort(([a], [b]) => Number(b) - Number(a))
      .map(([n, b]) => row(`#${n} (${b.stages.join(", ")})`, b)),
    "",
  ];
  if (r.perBuiltTicket) {
    const p = r.perBuiltTicket;
    lines.push(
      `One built ticket costs about ${fmtUsd(p.avgUsd)} at API prices ` +
        `(${fmtTokens(Math.round(p.avgTokensIn))} tokens in, ${fmtTokens(Math.round(p.avgTokensOut))} out), ` +
        `averaged over ${p.tickets} ticket(s) with an implement run.`
    );
  }
  lines.push(
    "API price = what the tokens would cost billed per token. On a Claude subscription the same tokens count against its usage limits instead."
  );
  return lines.join("\n");
};
