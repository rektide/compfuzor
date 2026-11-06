import { Effect, Exit, Cause, Schema } from "effect";
import { readFile } from "node:fs/promises";
import { type Binding, AbsolutePath } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { process as runProcess } from "../execution/process.ts";
import { Baseline, sha512 } from "./descriptor.ts";

export const Candidate = Schema.Struct({
  id: Schema.String,
  node: AbsolutePath,
  entry: AbsolutePath,
  args: Schema.Array(Schema.String),
});
export type Candidate = typeof Candidate.Type;
export const SelectionSpec = Schema.Struct({
  changed: Schema.optional(Schema.Struct({ candidate: Candidate, baseline: Baseline })),
  canonical: Schema.optional(Candidate),
  deployed: Schema.optional(Candidate),
  requires: Schema.Array(Schema.String),
  modules: Schema.Array(Schema.String),
});
export type SelectionSpec = typeof SelectionSpec.Type;
const Handshake = Schema.Struct({
  abi: Schema.Literal("runtime2/native-host-v2"),
  capabilities: Schema.Array(Schema.String),
  effect: Schema.Literal("4.0.0-rc.118"),
  modules: Schema.Array(Schema.String),
});
export const changedSince = (baseline: typeof Baseline.Type) =>
  io("provider", "compare-baseline", async () => {
    for (const entry of baseline) {
      try {
        if (sha512(await readFile(entry.file)) !== entry.digest) return true;
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === "ENOENT") return true;
        throw cause;
      }
    }
    return false;
  });
const launch = (candidate: Candidate, binding: Binding, args: readonly string[]) =>
  runProcess(
    {
      ...binding,
      execution: { ...binding.execution, tools: { selectedProvider: candidate.node } },
    },
    { tool: "selectedProvider", args: [candidate.entry, ...candidate.args, ...args] },
  );

/** Probe compatibility before selecting. This does NOT catch/retry selected work. */
export const selectProvider = Effect.fn("provider.select")(function* (
  input: SelectionSpec,
  binding: Binding,
) {
  const spec = yield* decode(SelectionSpec, input);
  const candidates: Candidate[] = [];
  const examined: { id: string; state: string; detail?: string }[] = [];
  if (spec.changed) {
    if (yield* changedSince(spec.changed.baseline)) candidates.push(spec.changed.candidate);
    else examined.push({ id: spec.changed.candidate.id, state: "baseline-unchanged" });
  }
  if (spec.canonical) candidates.push(spec.canonical);
  if (spec.deployed) candidates.push(spec.deployed);
  for (const candidate of candidates) {
    const probe = yield* Effect.exit(
      Effect.gen(function* () {
        const result = yield* launch(candidate, binding, ["handshake"]);
        if (result.code !== 0)
          return yield* fault(
            "provider",
            "probe-exit",
            `${result.code}: ${result.stderr}${result.stdout}`,
          );
        const raw = yield* io(
          "provider",
          "parse-handshake",
          async () => JSON.parse(result.stdout) as unknown,
        );
        const handshake = yield* decode(Handshake, raw);
        const missing = [
          ...spec.requires.filter((item) => !handshake.capabilities.includes(item)),
          ...spec.modules.filter((item) => !handshake.modules.includes(item)),
        ];
        if (missing.length)
          return yield* fault("provider", "probe-incompatible", missing.join(", "));
        return handshake;
      }),
    );
    if (Exit.isSuccess(probe))
      return {
        candidate,
        handshake: probe.value,
        examined: [...examined, { id: candidate.id, state: "selected" }],
      };
    examined.push({
      id: candidate.id,
      state: "unavailable-or-incompatible",
      detail: Cause.pretty(probe.cause),
    });
  }
  return yield* fault("provider", "none-compatible", JSON.stringify(examined));
});
/** Exactly one selected launch. Nonzero rc, interruption or spawn failure has NO fallback path. */
export const runSelected = (
  selection: { readonly candidate: Candidate },
  binding: Binding,
  args: readonly string[],
) => launch(selection.candidate, binding, args);
