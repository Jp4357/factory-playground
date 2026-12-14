// Token accounting for factory agent runs.
//
// Claude Code writes every model call of a session to a JSONL file under
// ~/.claude/projects/, with the call's token counts. A factory job runs on a
// fresh VM, so every session file there belongs to that job: the work run, its
// structured-output follow-up, retries and any subagents. Summing them gives
// what the job spent, including runs that failed half-way.

export type Tokens = {
  calls: number;
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
};

export type ModelUsage = Tokens & {
  model: string;
  /** API list-price equivalent in USD; null for a model with no known price. */
  usd: number | null;
};

export type RunUsage = {
  stage: string;
  issues: number[];
  pr: number | null;
  runId: string;
  runUrl: string;
  recordedAt: string;
  sessionFiles: number;
  models: ModelUsage[];
  total: Tokens & { usd: number; unpricedModels: string[] };
};

/** USD per million tokens, API list prices (checked 2026-12-14). */
type Rates = {
  input: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  output: number;
};

export const PRICES: Record<string, Rates> = {
  "claude-opus-5-5": { input: 4, cacheWrite5m: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 },
  "claude-sonnet-5-5": { input: 2, cacheWrite5m: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 },
  "claude-haiku-5-5": { input: 0.1, cacheWrite5m: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5 },
  "claude-fable-5-2": { input: 8, cacheWrite5m: 10, cacheWrite1h: 16, cacheRead: 0.2, output: 40 },
};

export const emptyTokens = (): Tokens => ({
  calls: 0,
  input: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
  output: 0,
});

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

type Call = { model: string; tokens: Tokens };

/**
 * Collects the model calls of one session file into `calls`, keyed by message
 * id. Claude Code writes one line per content block of a message, each with the
 * message's usage, and a resumed session can repeat earlier messages, so a
 * message is counted once however often it appears. Lines that aren't JSON or
 * aren't assistant messages are skipped.
 */
export const collectCalls = (jsonl: string, calls: Map<string, Call>): void => {
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    let entry: any;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry?.type !== "assistant") continue;
    const message = entry.message;
    const usage = message?.usage;
    const model = message?.model;
    if (!usage || typeof model !== "string" || model === "<synthetic>") continue;
    const key = message.id ?? entry.requestId ?? entry.uuid;
    if (!key) continue;

    const written = num(usage.cache_creation_input_tokens);
    const split = usage.cache_creation;
    const write1h = split ? num(split.ephemeral_1h_input_tokens) : 0;
    const write5m = split ? num(split.ephemeral_5m_input_tokens) : written;

    calls.set(key, {
      model,
      tokens: {
        calls: 1,
        input: num(usage.input_tokens),
        cacheWrite5m: write5m,
        cacheWrite1h: write1h,
        cacheRead: num(usage.cache_read_input_tokens),
        output: num(usage.output_tokens),
      },
    });
  }
};

const add = (a: Tokens, b: Tokens): Tokens => ({
  calls: a.calls + b.calls,
  input: a.input + b.input,
  cacheWrite5m: a.cacheWrite5m + b.cacheWrite5m,
  cacheWrite1h: a.cacheWrite1h + b.cacheWrite1h,
  cacheRead: a.cacheRead + b.cacheRead,
  output: a.output + b.output,
});

/** Rates for a model id, allowing a date or other suffix after a known id. */
export const ratesFor = (model: string): Rates | undefined =>
  PRICES[model] ??
  Object.entries(PRICES).find(([id]) => model.startsWith(`${id}-`) || model.startsWith(`${id}@`))?.[1];

export const priceOf = (model: string, t: Tokens): number | null => {
  const r = ratesFor(model);
  if (!r) return null;
  return (
    (t.input * r.input +
      t.cacheWrite5m * r.cacheWrite5m +
      t.cacheWrite1h * r.cacheWrite1h +
      t.cacheRead * r.cacheRead +
      t.output * r.output) /
    1_000_000
  );
};

/** Per-model totals and the run total for a set of collected calls. */
export const summarize = (
  calls: Map<string, Call>
): { models: ModelUsage[]; total: RunUsage["total"] } => {
  const byModel = new Map<string, Tokens>();
  for (const { model, tokens } of calls.values()) {
    byModel.set(model, add(byModel.get(model) ?? emptyTokens(), tokens));
  }
  const models = [...byModel.entries()]
    .map(([model, t]) => ({ model, ...t, usd: priceOf(model, t) }))
    .sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
  let total: Tokens = emptyTokens();
  for (const m of models) total = add(total, m);
  return {
    models,
    total: {
      ...total,
      usd: models.reduce((sum, m) => sum + (m.usd ?? 0), 0),
      unpricedModels: models.filter((m) => m.usd === null).map((m) => m.model),
    },
  };
};

/** All input tokens the model read: fresh, written to cache, and read from cache. */
export const inputSeen = (t: Tokens): number =>
  t.input + t.cacheWrite5m + t.cacheWrite1h + t.cacheRead;

export const fmtTokens = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(n);

export const fmtUsd = (n: number): string => `$${n.toFixed(2)}`;

/** One line for a status comment. */
export const usageLine = (u: Pick<RunUsage, "total">): string => {
  const t = u.total;
  if (t.calls === 0) return "Tokens: no model calls were recorded.";
  const seen = inputSeen(t);
  const cached = seen === 0 ? 0 : Math.round((t.cacheRead / seen) * 100);
  const unpriced = t.unpricedModels.length ? ` (not priced: ${t.unpricedModels.join(", ")})` : "";
  return (
    `Tokens: ${fmtTokens(seen)} in (${cached}% from cache), ${fmtTokens(t.output)} out, ` +
    `${t.calls} model calls, about ${fmtUsd(t.usd)} at API prices${unpriced}.`
  );
};

/** A Markdown table of a run's usage, for the job summary. */
export const usageTable = (u: RunUsage): string => {
  const rows = u.models.map(
    (m) =>
      `| ${m.model} | ${m.calls} | ${fmtTokens(m.input)} | ${fmtTokens(m.cacheWrite5m + m.cacheWrite1h)} | ` +
      `${fmtTokens(m.cacheRead)} | ${fmtTokens(m.output)} | ${m.usd === null ? "n/a" : fmtUsd(m.usd)} |`
  );
  const t = u.total;
  return [
    `### Token usage: ${u.stage}`,
    "",
    "| Model | Calls | Input | Cache write | Cache read | Output | API price |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...rows,
    `| **Total** | ${t.calls} | ${fmtTokens(t.input)} | ${fmtTokens(t.cacheWrite5m + t.cacheWrite1h)} | ` +
      `${fmtTokens(t.cacheRead)} | ${fmtTokens(t.output)} | **${fmtUsd(t.usd)}** |`,
    "",
    `${u.sessionFiles} session file(s). The price is what these tokens would cost on the API; ` +
      "on a Claude subscription they count against its usage limits instead.",
    "",
  ].join("\n");
};
