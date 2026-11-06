import { Effect, Schema } from "effect";
import { mkdir, writeFile, rename, symlink, realpath, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Binding } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { digest } from "../files/snapshot.ts";
import { Membership } from "./catalog.ts";
import { type HostManifest, type Launcher, quote } from "../host/manifest.ts";

const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  generation: Schema.String,
  binding: Binding,
  members: Schema.Array(Schema.Struct({ file: Schema.String, digest: Schema.String })),
});
export interface Publication {
  readonly generation: string;
  readonly physical: string;
  readonly binding: Binding;
  readonly generated: readonly Membership[];
  readonly local: readonly Membership[];
  readonly members: readonly Membership[];
}

/** Exact retained generation. Local contributions live OUTSIDE the generated pointer. */
export const publish = Effect.fn("publication.publish")(function* (
  root: string,
  binding: Binding,
  input: readonly Membership[],
  executable?: { readonly launcher: Launcher; readonly modules: HostManifest["modules"] },
) {
  const members = yield* decode(Schema.Array(Membership), input);
  const names = new Set<string>();
  for (const item of members) {
    if (names.has(item.id)) return yield* fault("publication", "duplicate-member", item.id);
    names.add(item.id);
  }
  const generation = randomUUID();
  const base = path.join(root, "generations");
  const temporary = path.join(base, `.staging-${generation}`);
  const physical = path.join(base, generation);
  const entries: { file: string; digest: string }[] = [];
  yield* io("publication", "stage", async () => {
    await mkdir(path.join(temporary, "actions.d"), { recursive: true });
    await mkdir(path.join(root, "local.d"), { recursive: true });
    for (const item of [...members].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))) {
      const file = `${String(entries.length).padStart(4, "0")}-${encodeURIComponent(item.id)}.json`;
      const content = `${JSON.stringify(item)}\n`;
      await writeFile(path.join(temporary, "actions.d", file), content);
      entries.push({ file, digest: digest(content) });
    }
    if (executable) {
      const bound = path.join(physical, "host.json");
      await writeFile(
        path.join(temporary, "host.json"),
        `${JSON.stringify({ version: 2, binding, modules: executable.modules, members }, null, 2)}\n`,
      );
      await mkdir(path.join(temporary, "members.d"));
      await mkdir(path.join(temporary, "bin"));
      const launch = `#!/bin/sh\nexec ${quote(executable.launcher.node)} ${quote(executable.launcher.entry)} --host ${quote(bound)}`;
      for (const member of members)
        await writeFile(
          path.join(temporary, "members.d", encodeURIComponent(member.id)),
          `${launch} member ${quote(member.id)} "$@"\n`,
          { mode: 0o755 },
        );
      for (const collection of new Set(members.map((member) => member.collection)))
        await writeFile(
          path.join(temporary, "bin", encodeURIComponent(collection)),
          `${launch} run ${quote(collection)} "$@"\n`,
          { mode: 0o755 },
        );
    }
    await writeFile(
      path.join(temporary, "manifest.json"),
      `${JSON.stringify({ version: 1, generation, binding, members: entries }, null, 2)}\n`,
    );
    await rename(temporary, physical);
    const pointer = path.join(root, `.current-${generation}`);
    await symlink(path.relative(root, physical), pointer);
    await rename(pointer, path.join(root, "current"));
  });
  return { generation, physical };
});

export const loadPublication = Effect.fn("publication.load")(function* (root: string) {
  const physical = yield* io("publication", "resolve", () => realpath(path.join(root, "current")));
  const content = yield* io("publication", "manifest", () =>
    readFile(path.join(physical, "manifest.json"), "utf8"),
  );
  const manifest = yield* io(
    "publication",
    "parse",
    async () => JSON.parse(content) as unknown,
  ).pipe(Effect.flatMap((value) => decode(Manifest, value)));
  const generated: Membership[] = [];
  const seenFiles = new Set<string>();
  for (const entry of manifest.members) {
    if (path.basename(entry.file) !== entry.file || seenFiles.has(entry.file))
      return yield* fault("publication", "invalid-entry", entry.file);
    seenFiles.add(entry.file);
    const bytes = yield* io("publication", "member", () =>
      readFile(path.join(physical, "actions.d", entry.file), "utf8"),
    );
    if (digest(bytes) !== entry.digest)
      return yield* fault("publication", "changed-member", entry.file);
    generated.push(
      yield* io("publication", "parse-member", async () => JSON.parse(bytes) as unknown).pipe(
        Effect.flatMap((value) => decode(Membership, value)),
      ),
    );
  }
  const actual = yield* io("publication", "inventory", () =>
    readdir(path.join(physical, "actions.d")),
  );
  if (actual.length !== seenFiles.size || actual.some((file) => !seenFiles.has(file)))
    return yield* fault("publication", "unexpected-generated-member", physical);
  const local: Membership[] = [];
  const localFiles = yield* io("publication", "local", () => readdir(path.join(root, "local.d")));
  for (const file of localFiles.sort()) {
    if (!file.endsWith(".json")) continue;
    const bytes = yield* io("publication", "local-member", () =>
      readFile(path.join(root, "local.d", file), "utf8"),
    );
    local.push(
      yield* io("publication", "local-parse", async () => JSON.parse(bytes) as unknown).pipe(
        Effect.flatMap((value) => decode(Membership, value)),
      ),
    );
  }
  const names = new Set<string>();
  const members = [...generated, ...local];
  for (const item of members) {
    if (names.has(item.id)) return yield* fault("publication", "membership-conflict", item.id);
    names.add(item.id);
  }
  return {
    generation: manifest.generation,
    physical,
    binding: manifest.binding,
    generated,
    local,
    members,
  } satisfies Publication;
});
