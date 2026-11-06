import { Effect, Schema } from "effect";
import { readFile, mkdir, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { within, type Binding } from "../core/binding.ts";
import { admitted, Invocation, program, occurrenceKey } from "../core/program.ts";
import { fault, io, Fault } from "../core/fault.ts";
import { Snapshot, snapshot, verifySnapshot } from "./snapshot.ts";
import { Artifact, inspectArtifact } from "../materials/artifact.ts";

export const quoteShell = (text: string): string => `'${text.replaceAll("'", `'"'"'`)}'`;

/** Small useful native helper, deliberately not another public Workflow. */
export function renderBlock(original: string, id: string, body: string): string {
  if (!/^[A-Za-z0-9_./-]+$/.test(id)) throw fault("block", "invalid-id", id);
  const begin = `# runtime2 begin ${id}`;
  const end = `# runtime2 end ${id}`;
  const lines = original.replaceAll("\r\n", "\n").split("\n");
  const starts = lines.flatMap((line, index) => (line === begin ? [index] : []));
  const ends = lines.flatMap((line, index) => (line === end ? [index] : []));
  if (starts.length !== ends.length || starts.length > 1 || (starts.length && starts[0] >= ends[0]))
    throw fault("block", "malformed-markers", id);
  if (body.split("\n").some((line) => line === begin || line === end))
    throw fault("block", "nested-marker", id);
  const block = `${begin}\n${body.replace(/\n*$/, "")}\n${end}`;
  if (!starts.length) return `${original.replace(/\n*$/, "")}${original ? "\n" : ""}${block}\n`;
  return [...lines.slice(0, starts[0]), block, ...lines.slice(ends[0] + 1)].join("\n");
}

export function blockProgram(options: {
  readonly id: string;
  readonly validate?: (candidate: string, binding: Binding) => Effect.Effect<void, Fault>;
}) {
  const Request = Schema.Struct({ file: Schema.String, block: Schema.String, body: Schema.String });
  return program({
    id: options.id,
    description:
      "Update one native managed block, preserving surrounding content and validating the whole file before atomic replacement",
    request: Request,
    admission: Schema.Struct({ ...Request.fields, observed: Snapshot }),
    result: Schema.Struct({ artifact: Artifact, changed: Schema.Boolean }),
    admit: (request, context) =>
      Effect.gen(function* () {
        const observed = yield* snapshot(within(context.binding.target.root, request.file));
        return admitted(
          { ...request, observed },
          {
            claims: [
              "one-entry-managed-block",
              "candidate-validation",
              "atomic-rename/no-crash-durability",
            ],
          },
        );
      }),
    body: (input) =>
      Effect.gen(function* () {
        const current = yield* Invocation;
        yield* verifySnapshot(input.observed);
        const original = input.observed.exists
          ? yield* io("block", "read", () => readFile(input.observed.path, "utf8"))
          : "";
        const content = yield* Effect.try({
          try: () => renderBlock(original, input.block, input.body),
          catch: (cause) =>
            cause instanceof Fault ? cause : fault("block", "render", String(cause)),
        });
        const temporary = `${input.observed.path}.runtime2-${randomUUID()}`;
        yield* io("block", "parent", () =>
          mkdir(path.dirname(input.observed.path), { recursive: true }),
        );
        return yield* Effect.acquireUseRelease(
          io("block", "candidate", () =>
            writeFile(temporary, content, {
              mode:
                input.observed.exists && input.observed.kind === "file"
                  ? input.observed.mode
                  : 0o644,
            }),
          ),
          () =>
            Effect.gen(function* () {
              if (options.validate) yield* options.validate(temporary, current.binding);
              yield* verifySnapshot(input.observed);
              if (content !== original)
                yield* io("block", "commit", () => rename(temporary, input.observed.path));
              return {
                artifact: yield* inspectArtifact(
                  input.observed.path,
                  occurrenceKey(current),
                  input.block,
                  "text/x-shellscript",
                ),
                changed: content !== original,
              };
            }),
          () => io("block", "cleanup", () => rm(temporary, { force: true })).pipe(Effect.orDie),
        );
      }),
  });
}
