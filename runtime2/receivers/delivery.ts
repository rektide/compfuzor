import { Cause, Effect, Exit, Schema } from "effect";
import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Binding, type Binding as BindingType, within } from "../core/binding.ts";
import { admitted, Invocation, program } from "../core/program.ts";
import { fault, io, type Fault } from "../core/fault.ts";
import { Artifact, verifyArtifact } from "../materials/artifact.ts";
import { Snapshot, snapshot, verifySnapshot } from "../files/snapshot.ts";
import { type Resource, type Input, file, bindResource } from "../config/resource.ts";
import { prepare } from "../config/transaction.ts";

export interface Receiver {
  readonly id: string;
  readonly binding: BindingType;
  readonly slot: string;
  readonly resource: (incoming: Input) => Resource;
  readonly accepts: (offer: Artifact) => Effect.Effect<void, Fault>;
  readonly afterCommit?: Effect.Effect<void, Fault>;
}
const Selected = Schema.Struct({
  id: Schema.String,
  binding: Binding,
  slot: Snapshot,
  outputs: Schema.Array(Snapshot),
});
export const ReceiverOutcome = Schema.Struct({
  id: Schema.String,
  state: Schema.Literals(["updated", "failed", "committed-uncertain", "not-attempted"]),
  effects: Schema.Literals(["none", "partial", "committed"]),
  message: Schema.String,
});
const Request = Schema.Struct({
  offer: Artifact,
  receivers: Schema.Array(Schema.String),
  policy: Schema.Literals(["continue-independent", "fail-fast"]),
});
const Admission = Schema.Struct({ ...Request.fields, selected: Schema.Array(Selected) });

/** Registration rollback and post-commit uncertainty are owned here, not generic middleware. */
export function receiverProgram(id: string, receivers: readonly Receiver[]) {
  const byId = new Map(receivers.map((receiver) => [receiver.id, receiver]));
  if (byId.size !== receivers.length) throw fault("receiver", "duplicate-receiver", id);
  return program({
    id,
    description:
      "Deliver one material offer through independent receiver-owned CONFIG transactions",
    request: Request,
    admission: Admission,
    result: Schema.Struct({ outcomes: Schema.Array(ReceiverOutcome), policy: Schema.String }),
    admit: (request) =>
      Effect.gen(function* () {
        const selected: (typeof Selected.Type)[] = [];
        if (new Set(request.receivers).size !== request.receivers.length)
          return yield* fault("receiver", "duplicate-selection", id);
        for (const name of request.receivers) {
          const receiver = byId.get(name);
          if (!receiver) return yield* fault("receiver", "unknown-receiver", name);
          yield* receiver.accepts(request.offer);
          const slot = yield* snapshot(within(receiver.binding.target.root, receiver.slot));
          const resource = receiver.resource(file("incoming", slot.path));
          const bound = yield* bindResource(resource, receiver.binding);
          selected.push({
            id: name,
            binding: receiver.binding,
            slot,
            outputs: bound.recipes.map((item) => item.output),
          });
        }
        return admitted(
          { ...request, selected },
          {
            claims: [
              "selected-registration-mutation",
              "native-receiver-config-commit",
              "per-receiver-rollback-not-global",
            ],
            conditions: selected.map((receiver) => ({
              id: receiver.id,
              state: "observed" as const,
              description: "Exact receiver binding, input slot and output inventory",
            })),
          },
        );
      }),
    body: (input) =>
      Effect.gen(function* () {
        const current = yield* Invocation;
        const outcomes: (typeof ReceiverOutcome.Type)[] = [];
        let stopped = false;
        for (const selected of input.selected) {
          if (stopped) {
            outcomes.push({
              id: selected.id,
              state: "not-attempted",
              effects: "none",
              message: "Earlier receiver failed under fail-fast policy",
            });
            continue;
          }
          const receiver = byId.get(selected.id)!;
          let committed = false;
          let registered = false;
          const backup = `${selected.slot.path}.backup-${randomUUID()}`;
          const attempt = Effect.gen(function* () {
            yield* verifyArtifact(input.offer);
            yield* verifySnapshot(selected.slot);
            for (const output of selected.outputs) yield* verifySnapshot(output);
            const slot = selected.slot.path;
            yield* io("receiver", "register", async () => {
              await mkdir(path.dirname(slot), { recursive: true });
              if (selected.slot.exists) await rename(slot, backup);
              registered = true;
              await copyFile(input.offer.path, slot);
            });
            const registration = yield* snapshot(slot);
            const resource = receiver.resource(file("incoming", slot));
            const bound = yield* bindResource(resource, selected.binding);
            const candidate = yield* prepare(
              bound,
              path.join(selected.binding.target.root, ".runtime2/candidates"),
              current.occurrence,
            );
            // Compose receiver validation with exact-registration/output guards INSIDE commit.
            const result = yield* Effect.exit(
              candidate.commit([
                () =>
                  Effect.gen(function* () {
                    yield* verifySnapshot(registration);
                    for (const output of selected.outputs) yield* verifySnapshot(output);
                  }),
              ]),
            );
            if (Exit.isFailure(result)) {
              yield* candidate.dispose;
              return yield* Effect.failCause(result.cause);
            }
            committed = true;
            yield* current.evidence("receiver-config-committed", {
              receiver: selected.id,
              transaction: result.value.transaction,
            });
            yield* candidate.dispose;
            if (receiver.afterCommit) yield* receiver.afterCommit;
            yield* io("receiver", "remove-backup", () => rm(backup, { force: true }));
          });
          const result = yield* Effect.exit(attempt);
          if (Exit.isSuccess(result))
            outcomes.push({
              id: selected.id,
              state: "updated",
              effects: "committed",
              message: "Registration and native CONFIG committed",
            });
          else if (committed)
            outcomes.push({
              id: selected.id,
              state: "committed-uncertain",
              effects: "committed",
              message: `${Cause.pretty(result.cause)}; native outputs and registration remain; backup: ${backup}`,
            });
          else {
            const restored = registered
              ? yield* Effect.exit(
                  io("receiver", "restore-registration", async () => {
                    await rm(selected.slot.path, { force: true });
                    if (selected.slot.exists) await rename(backup, selected.slot.path);
                  }),
                )
              : Exit.succeed(undefined);
            outcomes.push({
              id: selected.id,
              state: "failed",
              effects: Exit.isFailure(restored) ? "partial" : "none",
              message: Cause.pretty(result.cause),
            });
          }
          yield* current.evidence("receiver-outcome", outcomes.at(-1));
          if (Exit.isFailure(result) && input.policy === "fail-fast") stopped = true;
        }
        return { outcomes, policy: input.policy };
      }),
  });
}
