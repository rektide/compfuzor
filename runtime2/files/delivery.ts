import { Effect } from "effect";
import { mkdir, copyFile, chmod, rename, rm, symlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { io } from "../core/fault.ts";
import { type Snapshot, verifySnapshot } from "./snapshot.ts";
import { type Artifact, verifyArtifact, inspectArtifact } from "../materials/artifact.ts";

/** One atomically replaced entry. A series of these is explicitly NOT a transaction. */
export const deliver = Effect.fn("files.deliver")(function* (request: {
  readonly source: Artifact;
  readonly destination: Snapshot;
  readonly representation: "copy" | "link";
  readonly producer: string;
}) {
  yield* verifyArtifact(request.source);
  yield* verifySnapshot(request.destination);
  const destination = request.destination.path;
  const temporary = `${destination}.runtime2-${randomUUID()}`;
  yield* io("delivery", "parent", () => mkdir(path.dirname(destination), { recursive: true }));
  return yield* Effect.acquireUseRelease(
    io("delivery", "stage", async () => {
      if (request.representation === "link") await symlink(request.source.path, temporary);
      else {
        await copyFile(request.source.path, temporary);
        await chmod(temporary, request.source.mode);
      }
    }),
    () =>
      Effect.gen(function* () {
        yield* verifyArtifact(request.source);
        yield* verifySnapshot(request.destination);
        yield* io("delivery", "publish", () => rename(temporary, destination));
        return yield* inspectArtifact(
          destination,
          request.producer,
          request.source.name,
          request.source.mediaType,
        );
      }),
    () => io("delivery", "cleanup", () => rm(temporary, { force: true })).pipe(Effect.orDie),
  );
});
