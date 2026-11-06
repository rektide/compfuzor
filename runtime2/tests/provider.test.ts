import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, readFile, writeFile, rename, access, realpath } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { Cause, Effect, Exit, Option } from "effect";
import { bundleProvider } from "../provider/retained.ts";
import { selectProvider, runSelected } from "../provider/selection.ts";
import { sha512 } from "../provider/descriptor.ts";
import { loadExtension } from "../discovery/modules.ts";
import { fixture } from "../examples/components.ts";
import { checkedProcess, process as runProcess } from "../execution/process.ts";
import { binding, temporary, sourceRoot } from "./support.ts";

/** Normal package layout in a DISPOSABLE fixture, without borrowing mutable links. */
const copyPackages = async (directory: string) => {
  const installed = new Set<string>();
  const install = async (name: string, from: string): Promise<void> => {
    if (installed.has(name)) return;
    installed.add(name);
    const resolve = createRequire(path.join(from, "package.json"));
    const manifest = await realpath(resolve.resolve(`${name}/package.json`));
    const root = path.dirname(manifest);
    await cp(root, path.join(directory, name), {
      recursive: true,
      filter: (file) => !path.relative(root, file).split(path.sep).includes("node_modules"),
    });
    const pkg = JSON.parse(await readFile(manifest, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    for (const dependency of Object.keys(pkg.dependencies ?? {})) await install(dependency, root);
  };
  await mkdir(directory, { recursive: true });
  await install("effect", sourceRoot);
  await install("@effect/platform-node", sourceRoot);
};

void test(
  "retained provider bundles normal module/dependency closure and runs after fixture source AND dependencies are removed",
  { timeout: 60000 },
  async () => {
    const { root, cleanup } = await temporary();
    try {
      const editable = path.join(root, "editable");
      await cp(sourceRoot, editable, {
        recursive: true,
        filter: (file) =>
          !path
            .relative(sourceRoot, file)
            .split(path.sep)
            .some((part) => ["node_modules", "tests", "design"].includes(part)),
      });
      await copyPackages(path.join(editable, "node_modules"));
      const separateRuntime = await Effect.runPromise(
        Effect.exit(loadExtension(path.join(editable, "components/module.ts"))),
      );
      assert.ok(Exit.isFailure(separateRuntime));
      if (Exit.isFailure(separateRuntime)) {
        const error = Option.getOrUndefined(Cause.findErrorOption(separateRuntime.cause));
        assert.equal(error?.code, "runtime-identity");
      }
      const asset = path.join(root, "notice.txt");
      await writeFile(asset, "retained declared asset\n");
      const provider = await Effect.runPromise(
        bundleProvider({
          source: editable,
          destination: path.join(root, "delivered"),
          node: process.execPath,
          modules: {
            "native:components": path.join(editable, "components/module.ts"),
            "native:asset": path.join(editable, "examples/asset.ts"),
          },
          assets: { notice: asset },
        }),
      );
      assert.ok(
        provider.baseline.some((entry) =>
          entry.file.startsWith(path.join(editable, "node_modules")),
        ),
      );
      const effectManifest = path.join(editable, "node_modules/effect/package.json");
      const originalEffect = await readFile(effectManifest, "utf8");
      await writeFile(
        effectManifest,
        JSON.stringify({ ...JSON.parse(originalEffect), version: "0.0.0-incompatible-fixture" }),
      );
      const incompatible = await Effect.runPromise(
        Effect.exit(
          bundleProvider({
            source: editable,
            destination: path.join(root, "rejected-provider"),
            node: process.execPath,
            modules: {},
          }),
        ),
      );
      assert.ok(Exit.isFailure(incompatible));
      if (Exit.isFailure(incompatible))
        assert.equal(
          Option.getOrUndefined(Cause.findErrorOption(incompatible.cause))?.code,
          "dependency-abi",
        );
      await writeFile(effectManifest, originalEffect);
      const isolated = path.join(root, "isolated");
      await mkdir(isolated);
      await rename(
        path.join(editable, "node_modules"),
        path.join(isolated, "dependencies-unavailable"),
      );
      await rename(editable, path.join(isolated, "source-unavailable"));
      await rename(asset, path.join(isolated, "asset-unavailable"));
      await assert.rejects(access(editable));
      await assert.rejects(access(path.join(provider.provider.root, "node_modules")));
      const project = await fixture(path.join(root, "workload"));
      const selected = {
        ...project,
        execution: {
          ...project.execution,
          tools: { provider: path.join(provider.provider.root, "runtime2") },
        },
      };
      const argumentsForProject = [
        "--target",
        project.target.root,
        "--workload",
        project.workload!.root,
        "--module",
        "native:components",
        "--tool",
        "unit-validator=/usr/bin/systemd-analyze",
      ];
      const run = await Effect.runPromise(
        checkedProcess(selected, {
          tool: "provider",
          args: ["invoke", "components/compose-image", "[]", ...argumentsForProject],
        }),
      );
      const completed = JSON.parse(run.stdout) as {
        products: { name: string }[];
        validation: string;
        activation: string;
      };
      assert.deepEqual(
        completed.products.map((product) => product.name),
        ["database", "web"],
      );
      assert.match(completed.validation, /accepted/);
      assert.equal(completed.activation, "not-requested");
      assert.equal(
        await readFile(provider.provider.resources.notice, "utf8"),
        "retained declared asset\n",
      );
      const consumed = await Effect.runPromise(
        checkedProcess(selected, {
          tool: "provider",
          args: [
            "invoke",
            "asset/read-notice",
            "null",
            "--module",
            "native:asset",
            "--target",
            project.target.root,
          ],
        }),
      );
      assert.equal(JSON.parse(consumed.stdout), "retained declared asset\n");
      const published = JSON.parse(
        (
          await Effect.runPromise(
            checkedProcess(selected, {
              tool: "provider",
              args: ["publish", ...argumentsForProject],
            }),
          )
        ).stdout,
      ) as { physical: string };
      const direct = await Effect.runPromise(
        checkedProcess(
          {
            ...selected,
            execution: {
              ...selected.execution,
              tools: { member: path.join(published.physical, "members.d/components.plan") },
            },
          },
          { tool: "member", args: [] },
        ),
      );
      assert.match(direct.stdout, /database/);
      const selectedDeployed = await Effect.runPromise(
        selectProvider(
          {
            requires: ["native-program/v2"],
            modules: ["native:components"],
            canonical: {
              id: "missing-canonical",
              node: process.execPath,
              entry: path.join(root, "absent.mjs"),
              args: [],
            },
            deployed: {
              id: "retained",
              node: process.execPath,
              entry: provider.entry,
              args: ["--module", "native:components"],
            },
          },
          selected,
        ),
      );
      assert.equal(selectedDeployed.candidate.id, "retained");
      await writeFile(
        path.join(provider.provider.root, "main.mjs"),
        "throw Error('MUST NOT IMPORT CORRUPT CLOSURE');\n",
      );
      const rejected = await Effect.runPromise(
        runProcess(selected, { tool: "provider", args: ["handshake"] }),
      );
      assert.notEqual(rejected.code, 0);
      assert.match(rejected.stderr, /provider closure changed/);
      assert.doesNotMatch(rejected.stderr, /MUST NOT IMPORT/);
    } finally {
      await cleanup();
    }
  },
);

void test("changed → canonical → deployed selection checks retained baselines and NEVER retries a selected failed operation", async () => {
  const { root, cleanup } = await temporary();
  try {
    const source = path.join(root, "source.mjs");
    const canonical = path.join(root, "canonical.mjs");
    const marker = path.join(root, "effects");
    const script = (id: string, code: number) =>
      `import {appendFile} from 'node:fs/promises';\nif(process.argv.includes('handshake')) console.log(JSON.stringify({abi:'runtime2/native-host-v2',effect:'4.0.0-rc.118',capabilities:['native-program/v2'],modules:[]}));\nelse {await appendFile(${JSON.stringify(marker)}, ${JSON.stringify(id + "\n")});process.exitCode=${code};}\n`;
    await writeFile(source, script("source", 29));
    await writeFile(canonical, script("canonical", 0));
    const selectedBinding = binding(root);
    const malformed = await Effect.runPromise(
      Effect.exit(
        selectProvider(
          {
            changed: {
              candidate: { id: "empty-baseline", node: process.execPath, entry: source, args: [] },
              baseline: [],
            },
            requires: [],
            modules: [],
          },
          selectedBinding,
        ),
      ),
    );
    assert.ok(Exit.isFailure(malformed));
    const spec = {
      changed: {
        candidate: { id: "changed", node: process.execPath, entry: source, args: [] },
        baseline: [{ file: source, digest: sha512(await readFile(source)) }],
      },
      canonical: { id: "canonical", node: process.execPath, entry: canonical, args: [] },
      deployed: { id: "deployed", node: process.execPath, entry: canonical, args: [] },
      requires: ["native-program/v2"],
      modules: [],
    };
    assert.equal(
      (await Effect.runPromise(selectProvider(spec, selectedBinding))).candidate.id,
      "canonical",
    );
    await writeFile(source, script("source", 29) + "// editable change\n");
    const choice = await Effect.runPromise(selectProvider(spec, selectedBinding));
    assert.equal(choice.candidate.id, "changed");
    const failed = await Effect.runPromise(runSelected(choice, selectedBinding, ["mutate"]));
    assert.equal(failed.code, 29);
    assert.equal(await readFile(marker, "utf8"), "source\n");
    const config = path.join(root, "selection.json");
    await writeFile(config, JSON.stringify({ selection: spec, execution: selectedBinding }));
    const cli = await Effect.runPromise(
      runProcess(
        {
          ...selectedBinding,
          execution: { ...selectedBinding.execution, tools: { node: process.execPath } },
        },
        { tool: "node", args: [path.join(sourceRoot, "provider/choose.ts"), config, "mutate"] },
      ),
    );
    assert.equal(cli.code, 29);
    assert.equal(await readFile(marker, "utf8"), "source\nsource\n");
  } finally {
    await cleanup();
  }
});
