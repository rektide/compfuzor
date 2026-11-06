import { Effect, Exit, Cause } from "effect";
import { mkdtemp, mkdir, writeFile, rename, copyFile, chmod, rm, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fault, io, type Fault } from "../core/fault.ts";
import { type Artifact, inspectArtifact } from "../materials/artifact.ts";
import { digest, verifySnapshot } from "../files/snapshot.ts";
import { type CandidateReceipt } from "./recovery.ts";
import {
  type BoundResource,
  type CandidateHook,
  type CandidateView,
  type InputValue,
} from "./resource.ts";

export interface CommitResult {
  readonly resource: string;
  readonly transaction: string;
  readonly state: "committed";
  readonly artifacts: readonly Artifact[];
  readonly guarantee: "ordinary-failure-rollback/no-crash-atomicity";
}
export interface Candidate {
  readonly id: string;
  readonly view: CandidateView;
  readonly commit: (hooks?: readonly CandidateHook[]) => Effect.Effect<CommitResult, Fault>;
  readonly dispose: Effect.Effect<void, Fault>;
  readonly status: {
    readonly phase: string;
    readonly outputsCommitted: boolean;
    readonly directory: string;
  };
}
export interface PublicationDriver {
  readonly rename: typeof rename;
}

/** Scoped explicitly: caller owns dispose. Candidate bytes survive until disposal. */
export const prepare = Effect.fn("config.prepare")(function* (
  bound: BoundResource,
  scratch: string,
  producer: string,
  driver: PublicationDriver = { rename },
) {
  if (bound.recipes.length === 0)
    return yield* fault("config", "empty-selection", bound.resource.id);
  const ids = new Set<string>();
  const destinations = new Set<string>();
  for (const item of bound.recipes) {
    if (ids.has(item.recipe.id) || destinations.has(item.destination))
      return yield* fault("config", "duplicate-output", item.destination);
    ids.add(item.recipe.id);
    destinations.add(item.destination);
  }
  yield* io("config", "scratch-parent", () => mkdir(scratch, { recursive: true }));
  const directory = yield* io("config", "candidate-directory", () =>
    mkdtemp(path.join(scratch, "candidate-")),
  );
  const id = randomUUID();
  const inputs: InputValue[] = [];
  const files = new Map<string, { path: string; text: string; destination: string }>();
  const produce = Effect.gen(function* () {
    for (const { recipe, destination } of bound.recipes) {
      const selected =
        typeof recipe.inputs === "function" ? yield* recipe.inputs(bound.binding) : recipe.inputs;
      const values = yield* Effect.forEach(selected, (input) => input.read);
      inputs.push(...values);
      const context = { binding: bound.binding, inputs: values };
      const content = yield* recipe.process(context);
      const candidatePath = path.join(directory, `${files.size}.candidate`);
      yield* io("config", "candidate-write", () =>
        writeFile(candidatePath, content, { mode: recipe.mode ?? 0o644 }),
      );
      for (const validate of recipe.validators ?? []) yield* validate(candidatePath, context);
      files.set(recipe.id, { path: candidatePath, text: content, destination });
    }
    const view: CandidateView = { resource: bound.resource.id, files };
    if (bound.resource.validate) yield* bound.resource.validate(view);
    return view;
  });
  const produced = yield* Effect.exit(produce);
  if (Exit.isFailure(produced)) {
    yield* io("config", "discard-invalid", () => rm(directory, { recursive: true, force: true }));
    return yield* Effect.failCause(produced.cause);
  }
  const view = produced.value;
  const receipt: CandidateReceipt = {
    version: 1,
    id,
    resource: bound.resource.id,
    producer,
    target: bound.binding.target.id,
    phase: "prepared",
    published: 0,
    outputs: bound.recipes.map((item) => ({
      recipe: item.recipe.id,
      destination: item.destination,
      candidate: files.get(item.recipe.id)!.path,
      digest: digest(files.get(item.recipe.id)!.text),
      mode:
        item.recipe.mode ??
        (item.output.exists && item.output.kind === "file" ? item.output.mode : 0o644),
      original: item.output,
    })),
  };
  const saveReceipt = (phase: CandidateReceipt["phase"], published: number) =>
    io("config", "receipt", async () => {
      const temporary = path.join(directory, "receipt.json.next");
      await writeFile(temporary, `${JSON.stringify({ ...receipt, phase, published }, null, 2)}\n`, {
        mode: 0o600,
      });
      await rename(temporary, path.join(directory, "receipt.json"));
    });
  yield* saveReceipt("prepared", 0);
  let outputsCommitted = false;
  let state: "prepared" | "committing" | "committed" | "failed" | "disposed" = "prepared";
  const dispose = Effect.suspend(() => {
    if (state === "committing") return Effect.fail(fault("config", "candidate-busy", id));
    state = "disposed";
    return io("config", "dispose", async () => {
      await rm(directory, { recursive: true, force: true });
    });
  });
  const commit = (hooks: readonly CandidateHook[] = []): Effect.Effect<CommitResult, Fault> =>
    Effect.gen(function* () {
      if (state !== "prepared")
        return yield* fault("config", "candidate-consumed", `${id}: ${state}`);
      state = "committing";
      // Lock the whole target, even across different resource definitions. No automatic stale-lock pruning.
      const lock = path.join(bound.binding.target.root, ".runtime2-config.lock");
      yield* io("config", "target-root", () =>
        mkdir(bound.binding.target.root, { recursive: true }),
      );
      const acquire = io("config", "target-busy", () => mkdir(lock));
      const committed = yield* Effect.exit(
        Effect.acquireUseRelease(
          acquire,
          () =>
            Effect.gen(function* () {
              for (const item of bound.recipes) yield* verifySnapshot(item.output);
              for (const input of inputs) yield* input.verify;
              // Revalidate actual candidate bytes; a caller may inspect but not silently replace them.
              const verifyCandidates = Effect.forEach([...files], ([name, entry]) =>
                io("config", "candidate-read", () => readFile(entry.path, "utf8")).pipe(
                  Effect.flatMap((bytes) =>
                    bytes === entry.text
                      ? Effect.void
                      : Effect.fail(fault("config", "candidate-tampered", name)),
                  ),
                ),
              ).pipe(Effect.asVoid);
              yield* verifyCandidates;
              for (const hook of hooks) yield* hook(view);
              yield* verifyCandidates;
              for (const input of inputs) yield* input.verify;
              for (const item of bound.recipes) yield* verifySnapshot(item.output);
              return yield* Effect.uninterruptible(
                Effect.gen(function* () {
                  const applied: { destination: string; backup: string | null }[] = [];
                  const mutate = Effect.gen(function* () {
                    yield* saveReceipt("committing", 0);
                    for (const item of bound.recipes) {
                      const entry = files.get(item.recipe.id)!;
                      yield* io("config", "output-parent", () =>
                        mkdir(path.dirname(item.destination), { recursive: true }),
                      );
                      const staged = `${item.destination}.runtime2-${id}`;
                      const backup = item.output.exists
                        ? path.join(directory, `${applied.length}.backup`)
                        : null;
                      yield* io("config", "stage", async () => {
                        await copyFile(entry.path, staged);
                        await chmod(
                          staged,
                          item.recipe.mode ??
                            (item.output.exists && item.output.kind === "file"
                              ? item.output.mode
                              : 0o644),
                        );
                        if (backup) await driver.rename(item.destination, backup);
                      });
                      applied.push({ destination: item.destination, backup });
                      yield* io("config", "publish", () => driver.rename(staged, item.destination));
                      yield* saveReceipt("committing", applied.length);
                    }
                    outputsCommitted = true;
                  });
                  // Once publication starts, finish or ordinary-failure rollback before delivering interruption.
                  const mutation = yield* Effect.exit(Effect.uninterruptible(mutate));
                  if (Exit.isFailure(mutation)) {
                    const restored = yield* Effect.exit(
                      io("config", "rollback", async () => {
                        for (const entry of [...applied].reverse()) {
                          await rm(entry.destination, { force: true });
                          if (entry.backup) await driver.rename(entry.backup, entry.destination);
                        }
                      }),
                    );
                    yield* saveReceipt(
                      Exit.isFailure(restored) ? "partial" : "restored",
                      applied.length,
                    );
                    return yield* fault(
                      "config",
                      "publication-failed",
                      Cause.pretty(mutation.cause),
                      Exit.isFailure(restored) ? "partial" : "none",
                      Exit.isFailure(restored)
                        ? `Inspect retained candidate and backups: ${directory}`
                        : "Outputs restored; inspect candidate before new admission.",
                    );
                  }
                  state = "committed";
                  yield* saveReceipt("committed", applied.length);
                  const artifacts = yield* Effect.forEach(
                    bound.recipes,
                    ({ recipe, destination }) =>
                      inspectArtifact(destination, producer, recipe.id, "text/plain"),
                  );
                  return {
                    resource: bound.resource.id,
                    transaction: id,
                    state: "committed" as const,
                    artifacts,
                    guarantee: "ordinary-failure-rollback/no-crash-atomicity" as const,
                  };
                }),
              );
            }),
          () => io("config", "unlock", () => rm(lock, { recursive: true })).pipe(Effect.orDie),
        ),
      );
      if (Exit.isFailure(committed)) {
        state = "failed";
        if (outputsCommitted)
          return yield* fault(
            "config",
            "post-commit-failed",
            Cause.pretty(committed.cause),
            "committed",
            `Outputs committed. Inspect evidence at ${directory}; do not replay blindly.`,
          );
        return yield* Effect.failCause(committed.cause);
      }
      return committed.value;
    }).pipe(
      Effect.onExit(() =>
        Effect.sync(() => {
          if (state === "committing") state = "failed";
        }),
      ),
    );
  return {
    id,
    view,
    commit,
    dispose,
    get status() {
      return { phase: state, outputsCommitted, directory };
    },
  } satisfies Candidate;
});

export const assemble = Effect.fn("config.assemble")(function* (
  bound: BoundResource,
  scratch: string,
  producer: string,
  hooks: readonly CandidateHook[] = [],
) {
  const candidate = yield* prepare(bound, scratch, producer);
  const result = yield* Effect.exit(candidate.commit(hooks));
  // Failed/uncertain transactions retain evidence for inspection, not automatic replay.
  if (Exit.isFailure(result)) return yield* Effect.failCause(result.cause);
  yield* candidate.dispose.pipe(
    Effect.mapError((error) =>
      fault(
        "config",
        "post-commit-cleanup",
        error.message,
        "committed",
        "Outputs remain committed; clean candidate storage deliberately.",
      ),
    ),
  );
  return result.value;
});
