// Lines two runs up step by step, so a tester can see what an edit changed. Pure: no Supabase.

export type RunStepRecord = {
  step_order: number;
  step_name: string;
  model_key: string | null;
  instructions: string;
  output_text: string | null;
  output_image_url: string | null;
  duration_ms: number | null;
};

export type ComparedStep = {
  order: number;
  a: RunStepRecord | null;
  b: RunStepRecord | null;
  /** What differs in the step itself (each run keeps a copy of the instructions it ran with). */
  changed: { instructions: boolean; model: boolean; name: boolean; added: boolean; removed: boolean };
};

const same = (x: string | null | undefined, y: string | null | undefined) => (x ?? "").trim() === (y ?? "").trim();

export function compareRuns(a: RunStepRecord[], b: RunStepRecord[]): ComparedStep[] {
  const byOrder = (list: RunStepRecord[]) => new Map(list.map((s) => [s.step_order, s]));
  const left = byOrder(a);
  const right = byOrder(b);
  const orders = [...new Set([...left.keys(), ...right.keys()])].sort((x, y) => x - y);

  return orders.map((order) => {
    const sa = left.get(order) ?? null;
    const sb = right.get(order) ?? null;
    const both = sa && sb;
    return {
      order,
      a: sa,
      b: sb,
      changed: {
        instructions: !!both && !same(sa.instructions, sb.instructions),
        // Fallbacks can swap the model when one is busy, so only report a change in the model family.
        model: !!both && !same(modelFamily(sa.model_key), modelFamily(sb.model_key)),
        name: !!both && !same(sa.step_name, sb.step_name),
        added: !sa && !!sb,
        removed: !!sa && !sb,
      },
    };
  });
}

/** "gemini-3.5-flash-lite" and "gemini-3.5-flash" are both Gemini; "flux" is the image model. */
function modelFamily(key: string | null) {
  return (key ?? "").split("-")[0];
}

/** Number of steps whose setup differs between the two runs. */
export function changedStepCount(rows: ComparedStep[]) {
  return rows.filter((r) => Object.values(r.changed).some(Boolean)).length;
}

export function totalSeconds(steps: RunStepRecord[]) {
  return steps.reduce((sum, s) => sum + (s.duration_ms ?? 0), 0) / 1000;
}
