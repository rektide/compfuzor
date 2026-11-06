import { Effect, Schema } from "effect";
import { stat } from "node:fs/promises";
import { fault, io } from "../core/fault.ts";
import { snapshot } from "../files/snapshot.ts";
import { protocol } from "../core/program.ts";
import { AbsolutePath } from "../core/binding.ts";

export const Artifact = Schema.Struct({
  path: AbsolutePath,
  digest: Schema.String,
  size: Schema.Number,
  mode: Schema.Number,
  producer: Schema.String,
  name: Schema.String,
  mediaType: Schema.String,
});
export type Artifact = typeof Artifact.Type;
export const Materials = protocol<{ readonly description: string }>("compfuzor/materials/v1");

export const inspectArtifact = Effect.fn("materials.inspect")(function* (
  file: string,
  producer: string,
  name: string,
  mediaType = "application/octet-stream",
) {
  const observed = yield* snapshot(file);
  if (!observed.exists) return yield* fault("material", "missing", file);
  const info = yield* io("material", "stat", () => stat(file));
  return {
    path: observed.path,
    digest: observed.digest,
    size: info.size,
    mode: info.mode & 0o777,
    producer,
    name,
    mediaType,
  } satisfies Artifact;
});

export const verifyArtifact = Effect.fn("materials.verify")(function* (artifact: Artifact) {
  const now = yield* inspectArtifact(
    artifact.path,
    artifact.producer,
    artifact.name,
    artifact.mediaType,
  );
  if (now.digest !== artifact.digest || now.mode !== artifact.mode || now.size !== artifact.size) {
    return yield* fault("material", "changed-artifact", artifact.path);
  }
});
