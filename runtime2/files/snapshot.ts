import { Effect, Schema } from "effect";
import { createHash } from "node:crypto";
import { lstat, readFile, readlink, realpath } from "node:fs/promises";
import path from "node:path";
import { fault, io } from "../core/fault.ts";

export const digest = (bytes: string | Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
export const Snapshot = Schema.Struct({
  path: Schema.String,
  exists: Schema.Boolean,
  kind: Schema.Literals(["missing", "file", "link"]),
  digest: Schema.String,
  mode: Schema.Number,
  link: Schema.NullOr(Schema.String),
  ancestry: Schema.Array(Schema.Struct({ path: Schema.String, real: Schema.String })),
});
export type Snapshot = typeof Snapshot.Type;

/** Captures bytes and pathname topology. It does not provide filesystem isolation. */
export const snapshot = (file: string) =>
  io("files", "observe", async (): Promise<Snapshot> => {
    const absolute = path.resolve(file);
    const ancestry: { path: string; real: string }[] = [];
    let parent = path.dirname(absolute);
    for (;;) {
      try {
        ancestry.push({ path: parent, real: await realpath(parent) });
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
      }
      if (parent === path.dirname(parent)) break;
      parent = path.dirname(parent);
    }
    const info = await lstat(absolute).catch((cause: NodeJS.ErrnoException) => {
      if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
      return null;
    });
    if (!info) {
      return {
        path: absolute,
        exists: false,
        kind: "missing",
        digest: "",
        mode: 0,
        link: null,
        ancestry,
      };
    }
    if (!info.isFile() && !info.isSymbolicLink())
      throw fault("files", "unsupported-entry", absolute);
    const bytes = await readFile(absolute).catch((cause: NodeJS.ErrnoException) => {
      if (!info.isSymbolicLink() || cause.code !== "ENOENT") throw cause;
      return null;
    });
    return {
      path: absolute,
      exists: true,
      kind: info.isSymbolicLink() ? "link" : "file",
      digest: bytes === null ? "" : digest(bytes),
      mode: info.mode & 0o777,
      link: info.isSymbolicLink() ? await readlink(absolute) : null,
      ancestry,
    };
  });

export const verifySnapshot = Effect.fn("files.verifySnapshot")(function* (observed: Snapshot) {
  const current = yield* snapshot(observed.path);
  // Creating previously absent parents is expected; retargeting an existing parent is not.
  const stableParents = observed.ancestry.every((entry) =>
    current.ancestry.some((now) => entry.path === now.path && entry.real === now.real),
  );
  const safeNewParents = current.ancestry.every((entry) => {
    if (observed.ancestry.some((previous) => previous.path === entry.path)) return true;
    const ancestor = observed.ancestry.find((previous) => {
      const relative = path.relative(previous.path, entry.path);
      return (
        relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
      );
    });
    return (
      ancestor !== undefined &&
      entry.real === path.resolve(ancestor.real, path.relative(ancestor.path, entry.path))
    );
  });
  if (
    !stableParents ||
    !safeNewParents ||
    observed.exists !== current.exists ||
    observed.kind !== current.kind ||
    observed.digest !== current.digest ||
    observed.mode !== current.mode ||
    observed.link !== current.link
  ) {
    return yield* fault("files", "stale-observation", observed.path);
  }
});
