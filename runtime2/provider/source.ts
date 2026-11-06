import { Effect, Schema } from "effect";
import { cp, mkdir, writeFile, rename, symlink, realpath, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Provider, AbsolutePath } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";

export const SourceProvider = Schema.Struct({
  provider: Provider,
  node: AbsolutePath,
  entry: AbsolutePath,
  dependencies: AbsolutePath,
  guarantee: Schema.Literal("copied-source/shared-dependencies"),
});
const quote = (text: string) => `'${text.replaceAll("'", `'"'"'`)}'`;

/** Terminal local bootstrap: needs only the explicitly supplied working Node and
 * installed dependency tree, not an already installed runtime2 command. */
export const bootstrapSource = Effect.fn("provider.bootstrapSource")(function* (options: {
  readonly source: string;
  readonly destination: string;
  readonly node: string;
  readonly dependencies: string;
}) {
  const tail = path.relative(path.resolve(options.source), path.resolve(options.destination));
  if (!tail || (!tail.startsWith(`..${path.sep}`) && tail !== ".." && !path.isAbsolute(tail)))
    return yield* fault("provider", "recursive-destination", options.destination);
  const revision = randomUUID();
  const root = path.join(options.destination, "generations", revision);
  const dependencyRoot = yield* io("provider", "dependencies", () =>
    realpath(options.dependencies),
  );
  const effectPackage = yield* io(
    "provider",
    "effect-version",
    async () =>
      JSON.parse(await readFile(path.join(dependencyRoot, "effect/package.json"), "utf8")) as {
        version: string;
      },
  );
  if (effectPackage.version !== "4.0.0-rc.118")
    return yield* fault("provider", "effect-abi", effectPackage.version);
  yield* io("provider", "copy-source", async () => {
    await mkdir(root, { recursive: true });
    await cp(options.source, root, {
      recursive: true,
      errorOnExist: true,
      filter: (file) =>
        !path
          .relative(options.source, file)
          .split(path.sep)
          .some((part) => ["node_modules", "tests", "design", ".git", ".jj"].includes(part)),
    });
    await writeFile(path.join(root, "package.json"), '{"type":"module","private":true}\n');
    await symlink(dependencyRoot, path.join(root, "node_modules"));
  });
  const descriptor = {
    provider: {
      id: "runtime2/source",
      revision,
      root,
      protocol: "runtime2/native-v2" as const,
      resources: { effect: path.join(dependencyRoot, "effect"), node: options.node },
    },
    node: options.node,
    entry: path.join(root, "cli/entry.ts"),
    dependencies: dependencyRoot,
    guarantee: "copied-source/shared-dependencies" as const,
  };
  yield* io("provider", "publish", async () => {
    const descriptorPath = path.join(root, "provider.json");
    await writeFile(descriptorPath, `${JSON.stringify(descriptor, null, 2)}\n`);
    await writeFile(
      path.join(root, "runtime2"),
      `#!/bin/sh\nexec ${quote(options.node)} ${quote(descriptor.entry)} --provider ${quote(descriptorPath)} "$@"\n`,
      { mode: 0o755 },
    );
    const pointer = path.join(options.destination, `.current-${revision}`);
    await symlink(path.relative(options.destination, root), pointer);
    await rename(pointer, path.join(options.destination, "current"));
  });
  return descriptor;
});

export const loadSourceProvider = Effect.fn("provider.loadSourceProvider")(function* (
  file: string,
) {
  const raw = yield* io(
    "provider",
    "read",
    async () => JSON.parse(await readFile(file, "utf8")) as unknown,
  );
  return yield* decode(SourceProvider, raw);
});
