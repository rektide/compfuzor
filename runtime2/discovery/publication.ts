import { Effect, Schema } from "effect";
import {
  mkdir,
  writeFile,
  rename,
  symlink,
  realpath,
  readdir,
  readFile,
  lstat,
  chmod,
} from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Binding, within } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { digest } from "../files/snapshot.ts";
import { Membership } from "./catalog.ts";
import { type HostManifest, type Launcher, quote } from "../host/manifest.ts";

const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  generation: Schema.String,
  binding: Binding,
  members: Schema.Array(Schema.Struct({ file: Schema.String, digest: Schema.String })),
  executables: Schema.optional(
    Schema.Array(
      Schema.Struct({ file: Schema.String, digest: Schema.String, mode: Schema.Number }),
    ),
  ),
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
  const members = (yield* decode(Schema.Array(Membership), input)).toSorted(
    (a, b) => a.rank - b.rank || a.id.localeCompare(b.id),
  );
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
  const executables: { file: string; digest: string; mode: number }[] = [];
  yield* io("publication", "stage", async () => {
    await mkdir(path.join(temporary, "actions.d"), { recursive: true });
    await mkdir(path.join(root, "local.d"), { recursive: true });
    for (const item of [...members].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))) {
      const file = `${String(entries.length).padStart(4, "0")}-${encodeURIComponent(item.id)}.json`;
      const content = `${JSON.stringify(item)}\n`;
      await writeFile(path.join(temporary, "actions.d", file), content, { mode: 0o600 });
      await chmod(path.join(temporary, "actions.d", file), 0o600);
      entries.push({ file, digest: digest(content) });
    }
    if (executable) {
      const retain = async (file: string, content: string, mode: number) => {
        await writeFile(path.join(temporary, file), content, { mode });
        await chmod(path.join(temporary, file), mode);
        executables.push({ file, digest: digest(content), mode });
      };
      const bound = path.join(physical, "host.json");
      await retain(
        "host.json",
        `${JSON.stringify({ version: 2, publication: { root: path.resolve(root), generation }, binding, modules: executable.modules, members }, null, 2)}\n`,
        0o600,
      );
      await mkdir(path.join(temporary, "members.d"));
      await mkdir(path.join(temporary, "bin"));
      const launch = `#!/bin/sh\nexec ${quote(executable.launcher.node)} ${quote(executable.launcher.entry)} --host ${quote(bound)}`;
      for (const member of members)
        await retain(
          path.join("members.d", encodeURIComponent(member.id)),
          `${launch} member ${quote(member.id)} "$@"\n`,
          0o700,
        );
      for (const collection of new Set(members.map((member) => member.collection)))
        await retain(
          path.join("bin", encodeURIComponent(collection)),
          `${launch} run ${quote(collection)} "$@"\n`,
          0o700,
        );
    }
    await writeFile(
      path.join(temporary, "manifest.json"),
      `${JSON.stringify({ version: 1, generation, binding, members: entries, executables }, null, 2)}\n`,
      { mode: 0o600 },
    );
    await chmod(path.join(temporary, "manifest.json"), 0o600);
    await rename(temporary, physical);
    const pointer = path.join(root, `.current-${generation}`);
    await symlink(path.relative(root, physical), pointer);
    await rename(pointer, path.join(root, "current"));
  });
  return { generation, physical };
});

export const loadPublication = Effect.fn("publication.load")(function* (
  root: string,
  options: { readonly generation?: string; readonly local?: boolean } = {},
) {
  if (options.generation && path.basename(options.generation) !== options.generation)
    return yield* fault("publication", "invalid-generation", options.generation);
  const physical = yield* io("publication", "resolve", () =>
    realpath(
      options.generation
        ? path.join(root, "generations", options.generation)
        : path.join(root, "current"),
    ),
  );
  const content = yield* io("publication", "manifest", () =>
    readFile(path.join(physical, "manifest.json"), "utf8"),
  );
  const manifest = yield* io(
    "publication",
    "parse",
    async () => JSON.parse(content) as unknown,
  ).pipe(Effect.flatMap((value) => decode(Manifest, value)));
  if (options.generation && manifest.generation !== options.generation)
    return yield* fault("publication", "generation-mismatch", physical);
  for (const entry of manifest.executables ?? []) {
    const file = within(physical, entry.file);
    const observed = yield* io("publication", "read-generated-entry", async () => ({
      info: await lstat(file),
      bytes: await readFile(file),
    }));
    if (
      !observed.info.isFile() ||
      (observed.info.mode & 0o777) !== entry.mode ||
      digest(observed.bytes) !== entry.digest
    )
      return yield* fault("publication", "changed-generated-entry", entry.file);
  }
  if (manifest.executables?.length) {
    const actual = ["host.json"];
    for (const directory of ["bin", "members.d"])
      actual.push(
        ...(yield* io("publication", "entry-inventory", () =>
          readdir(path.join(physical, directory)),
        )).map((file) => path.join(directory, file)),
      );
    const expected = new Set(manifest.executables.map((entry) => entry.file));
    if (actual.length !== expected.size || actual.some((file) => !expected.has(file)))
      return yield* fault("publication", "unexpected-executable-entry", physical);
  }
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
  const localFiles =
    options.local === false
      ? []
      : yield* io("publication", "local", () => readdir(path.join(root, "local.d")));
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
