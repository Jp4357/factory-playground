import { describe, expect, it } from "vitest";
import { rollup } from "./rollup-lib.js";
import { collectCalls, priceOf, summarize, usageLine, type RunUsage } from "./usage.js";

const assistant = (id: string, model: string, usage: object) =>
  JSON.stringify({ type: "assistant", requestId: `req_${id}`, message: { id, model, usage } });

const opusCall = {
  input_tokens: 10,
  cache_creation_input_tokens: 1000,
  cache_read_input_tokens: 100_000,
  output_tokens: 500,
  cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 1000 },
};

describe("collectCalls", () => {
  it("counts a message once when it is written on several lines and in several files", () => {
    const calls = new Map();
    const line = assistant("msg_1", "claude-opus-5-5", opusCall);
    collectCalls([line, line, "not json", JSON.stringify({ type: "user" })].join("\n"), calls);
    collectCalls(line, calls); // a resumed session repeats it
    const { total } = summarize(calls);
    expect(total.calls).toBe(1);
    expect(total.cacheRead).toBe(100_000);
    expect(total.cacheWrite1h).toBe(1000);
  });

  it("treats an unsplit cache write as a 5-minute write and skips synthetic messages", () => {
    const calls = new Map();
    collectCalls(
      [
        assistant("a", "claude-haiku-5-5", { input_tokens: 5, cache_creation_input_tokens: 40, output_tokens: 1 }),
        assistant("b", "<synthetic>", { input_tokens: 0, output_tokens: 0 }),
      ].join("\n"),
      calls
    );
    const { total, models } = summarize(calls);
    expect(models.map((m) => m.model)).toEqual(["claude-haiku-5-5"]);
    expect(total.cacheWrite5m).toBe(40);
  });
});

describe("priceOf", () => {
  it("prices each kind of token at its own rate", () => {
    const t = { calls: 1, input: 1e6, cacheWrite5m: 1e6, cacheWrite1h: 1e6, cacheRead: 1e6, output: 1e6 };
    expect(priceOf("claude-opus-5-5", t)).toBeCloseTo(4 + 5 + 8 + 0.2 + 20);
    expect(priceOf("claude-opus-5-5-20260101", t)).toBeCloseTo(37.2);
    expect(priceOf("some-other-model", t)).toBeNull();
  });
});

describe("usageLine", () => {
  it("names unpriced models instead of hiding them", () => {
    const calls = new Map();
    collectCalls(assistant("x", "mystery-model", { input_tokens: 100, output_tokens: 10 }), calls);
    expect(usageLine(summarize(calls))).toContain("not priced: mystery-model");
  });
});

describe("rollup", () => {
  const run = (stage: string, issues: number[], usd: number): RunUsage => ({
    stage,
    issues,
    pr: null,
    runId: "1",
    runUrl: "",
    recordedAt: "2026-12-14T10:00:00Z",
    sessionFiles: 1,
    models: [],
    total: { calls: 1, input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 1000, output: 100, usd, unpricedModels: [] },
  });

  it("splits a batch run over its issues and averages built tickets", () => {
    const r = rollup([
      run("explore", [1, 2], 2),
      run("implement", [1], 3),
      run("review", [1], 1),
      run("implement", [2], 5),
    ]);
    expect(r.total.usd).toBe(11);
    expect(r.byStage.implement.usd).toBe(8);
    expect(r.byIssue["1"].usd).toBe(5); // 1 of explore + 3 + 1
    expect(r.byIssue["2"].usd).toBe(6);
    expect(r.perBuiltTicket?.avgUsd).toBe(5.5);
  });
});
