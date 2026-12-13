import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase-server";
import { when } from "@/components/RunCard";
import { RerunForm } from "@/components/Forms";
import { changedStepCount, compareRuns, totalSeconds, type RunStepRecord } from "@/lib/compare";

type Run = {
  id: number;
  chain_id: number;
  status: string;
  error: string | null;
  input_text: string | null;
  input_image_url: string | null;
  output_text: string | null;
  output_image_url: string | null;
  created_at: string;
  prompt_chains: { name: string } | null;
};

const RUN_FIELDS =
  "id, chain_id, status, error, input_text, input_image_url, output_text, output_image_url, created_at, prompt_chains(name)";
const STEP_FIELDS = "run_id, step_order, step_name, model_key, instructions, output_text, output_image_url, duration_ms";

function Output({ step }: { step: RunStepRecord | null }) {
  if (!step) return <p className="text-sm text-muted italic">This step didn&apos;t exist in this run.</p>;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs text-muted">
        {step.model_key ?? "default"}
        {step.duration_ms != null && ` · ${(step.duration_ms / 1000).toFixed(1)}s`}
      </span>
      {step.output_image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={step.output_image_url} alt={`Step ${step.step_order} output`} className="max-h-80 rounded-lg object-contain" />
      )}
      {step.output_text && <p className="text-sm whitespace-pre-wrap">{step.output_text}</p>}
    </div>
  );
}

/** Two runs of a chain side by side, step by step: did my edit make the output better? */
export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const params = await searchParams;
  const a = Number(params.a);
  const b = Number(params.b);
  if (!Number.isInteger(a) || !Number.isInteger(b)) notFound();
  const { supabase } = await requireAdmin();

  const [{ data: runs }, { data: steps }] = await Promise.all([
    supabase.from("prompt_chain_runs").select(RUN_FIELDS).in("id", [a, b]).returns<Run[]>(),
    supabase
      .from("prompt_chain_run_steps")
      .select(STEP_FIELDS)
      .in("run_id", [a, b])
      .order("step_order")
      .returns<(RunStepRecord & { run_id: number })[]>(),
  ]);
  const before = runs?.find((r) => r.id === a);
  const after = runs?.find((r) => r.id === b);
  if (!before || !after) notFound();

  const stepsOf = (id: number) => (steps ?? []).filter((s) => s.run_id === id);
  const rows = compareRuns(stepsOf(a), stepsOf(b));
  const changed = changedStepCount(rows);
  const sameInput = before.input_text === after.input_text && before.input_image_url === after.input_image_url;

  const header = (run: Run, label: string) => (
    <div className="flex flex-col gap-1">
      <span className="label">{label}</span>
      <Link href={`/runs/${run.id}`} className="font-bold hover:text-accent">
        Run #{run.id}
      </Link>
      <span className="text-xs text-muted">
        {when(run.created_at)} · {totalSeconds(stepsOf(run.id)).toFixed(1)}s
        {run.status === "failed" && <span className="text-danger"> · stopped: {run.error}</span>}
      </span>
    </div>
  );

  return (
    <main className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href={`/chains/${after.chain_id}`} className="text-sm text-muted hover:text-fg">
          ← {after.prompt_chains?.name ?? "Chain"}
        </Link>
        <h2 className="text-2xl font-bold">Compare runs</h2>
        <p className="text-sm text-muted">
          {sameInput ? "Same input" : "Different inputs"} ·{" "}
          {changed === 0
            ? "the steps were set up the same way, so any difference is the model's randomness"
            : `${changed} step${changed === 1 ? "" : "s"} changed between these runs (highlighted below)`}
        </p>
      </div>

      <section className="panel grid gap-5 p-6 md:grid-cols-2">
        {header(before, "Before")}
        {header(after, "After")}
        <div className="flex flex-col gap-2 md:col-span-2">
          <span className="label">Input{sameInput ? " (both runs)" : "s"}</span>
          <div className={`grid gap-4 ${sameInput ? "" : "md:grid-cols-2"}`}>
            {(sameInput ? [before] : [before, after]).map((r) => (
              <div key={r.id} className="flex items-start gap-3">
                {r.input_image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.input_image_url} alt="Input" className="h-24 w-24 rounded-lg bg-panel-2 object-cover" />
                )}
                {r.input_text && <p className="text-sm whitespace-pre-wrap">{r.input_text}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-lg font-bold">Step by step</h3>
        {rows.map((row) => {
          const edited = Object.values(row.changed).some(Boolean);
          const name = row.b?.step_name ?? row.a?.step_name;
          return (
            <article key={row.order} className={`panel flex flex-col gap-4 p-5 ${edited ? "border-accent" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-bg text-sm font-black text-accent-fg">
                  {row.order}
                </span>
                <span className="font-bold">{name}</span>
                {row.changed.instructions && <span className="badge">instructions edited</span>}
                {row.changed.model && <span className="badge">different model</span>}
                {row.changed.name && <span className="badge">renamed</span>}
                {row.changed.added && <span className="badge">new step</span>}
                {row.changed.removed && <span className="badge">step removed</span>}
                {!edited && <span className="text-xs text-muted">same setup</span>}
              </div>

              {row.changed.instructions && row.a && row.b && (
                <details open>
                  <summary className="cursor-pointer text-xs font-bold text-muted">What the instructions said</summary>
                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    <p className="border-l-2 border-line pl-3 font-mono text-[0.8rem] whitespace-pre-wrap text-muted">{row.a.instructions}</p>
                    <p className="border-l-2 border-accent pl-3 font-mono text-[0.8rem] whitespace-pre-wrap">{row.b.instructions}</p>
                  </div>
                </details>
              )}

              <div className="grid gap-5 md:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="label">Before · run #{before.id}</span>
                  <Output step={row.a} />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="label">After · run #{after.id}</span>
                  <Output step={row.b} />
                </div>
              </div>
            </article>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted">Neither run finished a step.</p>}
      </section>

      <section className="panel flex flex-col gap-3 p-5">
        <span className="label">Not there yet?</span>
        <p className="text-sm text-muted">
          Edit a step on the{" "}
          <Link href={`/chains/${after.chain_id}`} className="font-bold text-accent">
            chain page
          </Link>
          , then run it again on the same input.
        </p>
        <RerunForm runId={after.id} />
      </section>
    </main>
  );
}
