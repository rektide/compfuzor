import { Effect, Schema } from "effect";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { io, decode } from "../core/fault.ts";
import { Snapshot, snapshot } from "../files/snapshot.ts";

/** Evidence, not a resumable transaction log and not an ownership/pruning database. */
export const CandidateReceipt = Schema.Struct({
  version: Schema.Literal(1),
  id: Schema.String,
  resource: Schema.String,
  producer: Schema.String,
  target: Schema.String,
  phase: Schema.Literals(["prepared", "committing", "committed", "restored", "partial"]),
  published: Schema.Number,
  outputs: Schema.Array(
    Schema.Struct({
      recipe: Schema.String,
      destination: Schema.String,
      candidate: Schema.String,
      digest: Schema.String,
      mode: Schema.Number,
      original: Snapshot,
    }),
  ),
});
export type CandidateReceipt = typeof CandidateReceipt.Type;

export const inspectCandidate = Effect.fn("config.inspectCandidate")(function* (directory: string) {
  const raw = yield* io(
    "config-recovery",
    "read",
    async () => JSON.parse(await readFile(path.join(directory, "receipt.json"), "utf8")) as unknown,
  );
  const receipt = yield* decode(CandidateReceipt, raw);
  const outputs = [];
  for (const entry of receipt.outputs) {
    const observed = yield* snapshot(entry.destination);
    const matchesCandidate =
      observed.exists &&
      observed.kind === "file" &&
      observed.digest === entry.digest &&
      observed.mode === entry.mode;
    const matchesOriginal =
      observed.exists === entry.original.exists &&
      observed.kind === entry.original.kind &&
      observed.digest === entry.original.digest &&
      observed.link === entry.original.link &&
      observed.mode === entry.original.mode;
    outputs.push({
      recipe: entry.recipe,
      destination: entry.destination,
      state: matchesCandidate
        ? ("matches-produced" as const)
        : matchesOriginal
          ? ("matches-original" as const)
          : ("diverged" as const),
    });
  }
  return {
    receipt,
    outputs,
    recommendation:
      receipt.phase === "committed" &&
      outputs.every((output) => output.state === "matches-produced")
        ? "Outputs match this committed attempt. Candidate evidence may be deliberately disposed; no replay is needed."
        : outputs.every((output) => output.state === "matches-original")
          ? "Outputs match original observations. Make a new admission to retry; this handle cannot resume."
          : "Mixed or changed output state. Inspect retained backups and native consumers before a domain-specific repair.",
    guarantee: "fresh-content-inspection/no-automatic-repair" as const,
  };
});

export const listCandidates = Effect.fn("config.listCandidates")(function* (scratch: string) {
  const entries = yield* io("config-recovery", "inventory", () =>
    readdir(scratch, { withFileTypes: true }),
  );
  return entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("candidate-"))
    .map((entry) => path.join(scratch, entry.name));
});
