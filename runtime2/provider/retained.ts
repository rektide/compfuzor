import { Effect } from "effect";
import { build, type Loader } from "esbuild";
import { readFile, writeFile, mkdir, chmod, symlink, rename, realpath } from "node:fs/promises";
import { createRequire, isBuiltin } from "node:module";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { fault, io } from "../core/fault.ts";
import { within } from "../core/binding.ts";
import { quote } from "../host/manifest.ts";
import { RetainedProvider, sha512 } from "./descriptor.ts";

/** This file is a BUILD-TIME tool. The delivered host does not depend on esbuild. */
export const bundleProvider = Effect.fn("provider.bundle")(function* (options: {
  readonly source: string;
  readonly destination: string;
  readonly node: string;
  readonly modules: Readonly<Record<string, string>>;
  readonly assets?: Readonly<Record<string, string>>;
}) {
  const root = path.join(path.resolve(options.destination), "generations", randomUUID());
  const loaded = new Map<string, string>();
  const aliases = Object.keys(options.modules).sort();
  if (Object.keys(options.assets ?? {}).some((name) => ["profile", "entry", "node"].includes(name)))
    return yield* fault(
      "provider",
      "reserved-resource",
      "profile, entry and node are host-owned resource names",
    );
  if (aliases.some((alias) => !/^native:[a-zA-Z0-9/-]+$/.test(alias)))
    return yield* fault("provider", "invalid-module-alias", aliases.join(","));
  const versions = ["effect", "@effect/platform-node"];
  for (const name of versions) {
    const entry = createRequire(path.join(options.source, "package.json")).resolve(
      `${name}/package.json`,
    );
    const bytes = yield* io("provider", "package-version", () => readFile(entry, "utf8"));
    const parsed = JSON.parse(bytes) as { version: string };
    if (parsed.version !== "4.0.0-rc.118")
      return yield* fault("provider", "dependency-abi", `${name}@${parsed.version}`);
    loaded.set(entry, sha512(bytes));
  }
  const moduleDigests = Object.fromEntries(
    yield* Effect.forEach(aliases, (alias) =>
      io("provider", "module-entry", async () => {
        const file = await realpath(options.modules[alias]);
        const digest = sha512(await readFile(file));
        loaded.set(file, digest);
        return [alias, digest] as const;
      }),
    ),
  );
  const entrySource = [
    `import { Effect } from 'effect';`,
    `import * as NodeRuntime from '@effect/platform-node/NodeRuntime';`,
    `import { main } from ${JSON.stringify(path.join(options.source, "cli/main.ts"))};`,
    ...aliases.map(
      (alias, i) =>
        `import { extension as extension${i} } from ${JSON.stringify(path.resolve(options.modules[alias]))};`,
    ),
    `const builtins = { ${aliases.map((alias, i) => `${JSON.stringify(alias)}: { extension: extension${i}, digest: ${JSON.stringify(moduleDigests[alias])} }`).join(",")} };`,
    `export const run = (args, provider) => NodeRuntime.runMain(Effect.scoped(main(args, builtins, provider)).pipe(Effect.tapError(error => Effect.sync(() => console.error(error)))));`,
  ].join("\n");
  const bundled = yield* io("provider", "bundle", () =>
    build({
      stdin: {
        contents: entrySource,
        resolveDir: options.source,
        sourcefile: "retained-host.ts",
        loader: "ts",
      },
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node24",
      write: false,
      metafile: true,
      banner: {
        js: `import { createRequire as runtime2CreateRequire } from 'node:module'; const require = runtime2CreateRequire(import.meta.url);`,
      },
      plugins: [
        {
          name: "observed-closure",
          setup(build) {
            build.onLoad({ filter: /./ }, async ({ path: file }) => {
              const bytes = await readFile(file);
              const digest = sha512(bytes);
              if (loaded.has(file) && loaded.get(file) !== digest)
                throw fault("provider", "input-changed-during-build", file);
              loaded.set(file, digest);
              const extension = path.extname(file).slice(1);
              const loader: Loader =
                extension === "json"
                  ? "json"
                  : ["ts", "mts", "cts"].includes(extension)
                    ? "ts"
                    : "js";
              return { contents: bytes, loader };
            });
          },
        },
      ],
    }),
  );
  for (const output of Object.values(bundled.metafile.outputs))
    for (const imported of output.imports) {
      if (imported.external && !isBuiltin(imported.path))
        return yield* fault("provider", "unretained-external-import", imported.path);
    }
  // The inventory describes bytes supplied to the bundler, not a later reread.
  for (const [file, digest] of loaded)
    if (sha512(yield* io("provider", "verify-build-input", () => readFile(file))) !== digest)
      return yield* fault("provider", "input-changed-during-build", file);
  const code = bundled.outputFiles[0].contents;
  const assets = yield* Effect.forEach(Object.entries(options.assets ?? {}), ([name, file]) =>
    io("provider", "read-asset", async () => ({ name, file, bytes: await readFile(file) })),
  );
  const verifierFile = fileURLToPath(new URL("./verifier.mjs", import.meta.url));
  const verifier = yield* io("provider", "read-verifier", () => readFile(verifierFile));
  loaded.set(verifierFile, sha512(verifier));
  const resourcePaths: Record<string, string> = {
    profile: "retained",
    entry: path.join(root, "verify.mjs"),
    node: options.node,
  };
  const files: { file: string; digest: string; mode: number }[] = [];
  yield* io("provider", "stage-closure", async () => {
    await mkdir(root, { recursive: true });
    const retain = async (file: string, bytes: Uint8Array | string, mode = 0o644) => {
      const destination = within(root, file);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, bytes, { mode });
      await chmod(destination, mode);
      files.push({ file, digest: sha512(bytes), mode });
    };
    await retain("main.mjs", code);
    for (const asset of assets) {
      const relative = `assets/${encodeURIComponent(asset.name)}`;
      await retain(relative, asset.bytes);
      resourcePaths[asset.name] = path.join(root, relative);
      loaded.set(path.resolve(asset.file), sha512(asset.bytes));
    }
    await retain(
      "inputs.json",
      `${JSON.stringify(
        [...loaded].map(([file, digest]) => ({ file, digest })),
        null,
        2,
      )}\n`,
    );
    // Small standard-Node verifier runs BEFORE importing the retained host. It needs
    // no npm packages and rejects rogue files, symlinks, changed bytes and modes.
    await retain("verify.mjs", verifier);
    await retain(
      "runtime2",
      `#!/bin/sh\nexec ${quote(options.node)} ${quote(path.join(root, "verify.mjs"))} "$@"\n`,
      0o755,
    );
  });
  const revision = sha512(
    JSON.stringify({
      files: [...files].sort((a, b) => a.file.localeCompare(b.file)),
      modules: aliases,
      abi: "runtime2/native-host-v2",
      node: options.node,
    }),
  );
  const descriptor: RetainedProvider = {
    version: 2,
    provider: {
      id: "runtime2/retained",
      revision,
      root,
      protocol: "runtime2/native-v2",
      resources: resourcePaths,
    },
    node: options.node,
    entry: path.join(root, "verify.mjs"),
    abi: "runtime2/native-host-v2",
    effect: "4.0.0-rc.118",
    guarantee: "bundled-js/declared-assets/external-node-and-tools",
    files,
    modules: aliases,
    baseline: [...loaded].map(([file, digest]) => ({ file: path.resolve(file), digest })),
  };
  yield* io("provider", "publish-retained", async () => {
    await writeFile(path.join(root, "provider.json"), `${JSON.stringify(descriptor, null, 2)}\n`);
    const pointer = path.join(options.destination, `.current-${path.basename(root)}`);
    await symlink(path.relative(options.destination, root), pointer);
    await rename(pointer, path.join(options.destination, "current"));
  });
  return descriptor;
});
