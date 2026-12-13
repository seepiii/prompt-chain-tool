import { describe, expect, it } from "vitest";
import { changedStepCount, compareRuns, totalSeconds, type RunStepRecord } from "../compare";

const step = (order: number, over: Partial<RunStepRecord> = {}): RunStepRecord => ({
  step_order: order,
  step_name: `Step ${order}`,
  model_key: "gemini-3.5-flash",
  instructions: `Do thing ${order}`,
  output_text: `out ${order}`,
  output_image_url: null,
  duration_ms: 1000,
  ...over,
});

describe("compareRuns", () => {
  it("lines steps up by order and flags edited instructions", () => {
    const rows = compareRuns([step(1), step(2)], [step(1), step(2, { instructions: "Be funnier" })]);
    expect(rows.map((r) => r.order)).toEqual([1, 2]);
    expect(rows[0].changed.instructions).toBe(false);
    expect(rows[1].changed.instructions).toBe(true);
    expect(changedStepCount(rows)).toBe(1);
  });

  it("ignores whitespace-only edits and model fallbacks within the same family", () => {
    const rows = compareRuns(
      [step(1, { instructions: "Describe it. " })],
      [step(1, { instructions: "Describe it.", model_key: "gemini-3.5-flash-lite" })],
    );
    expect(rows[0].changed).toMatchObject({ instructions: false, model: false });
    expect(changedStepCount(rows)).toBe(0);
  });

  it("notices a different kind of model", () => {
    const rows = compareRuns([step(1, { model_key: "gemini-3.5-flash" })], [step(1, { model_key: "flux" })]);
    expect(rows[0].changed.model).toBe(true);
  });

  it("marks steps that exist in only one run", () => {
    const rows = compareRuns([step(1)], [step(1), step(2)]);
    expect(rows[1]).toMatchObject({ a: null, changed: { added: true, removed: false } });
    const back = compareRuns([step(1), step(2)], [step(1)]);
    expect(back[1].changed.removed).toBe(true);
  });

  it("adds up how long each run took", () => {
    expect(totalSeconds([step(1, { duration_ms: 1500 }), step(2, { duration_ms: null })])).toBe(1.5);
  });
});
