import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { buildVariant, type BuildCommands, type BuildSpec } from "../../files/mkosi/seedbuild.ts";

const scratch = fileURLToPath(new URL("../../.test-agent/seedbuild-unit/", import.meta.url));
const initial = "         0          0 4294967295\n";
const native = { ids: [0, 0, 0, 0], uidMap: initial, gidMap: initial };

async function fixture(t: TestContext) {
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, "build "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const spec: BuildSpec = {
    work: join(root, "work dir"),
    etc: join(root, "etc dir"),
    swap: "12G",
    nativeArgs: [],
  };
  const repartRoot = join(root, "repart dir");
  const repart = join(repartRoot, "bin/repart");
  const state = join(repartRoot, "var");
  const output = join(root, "effective output");
  const calls: { args: readonly string[]; capture: boolean }[] = [];
  let rendered: string;
  let reads = 0;
  await mkdir(dirname(repart), { recursive: true });
  await mkdir(spec.etc);
  await writeFile(join(spec.etc, "mkosi.conf"), "original");
  await writeFile(repart, "fixture renderer", { mode: 0o755 });
  function image(
    Image: string,
    Format: string,
    Output = Image,
    ForeignUIDRange = false,
    OutputDirectory: string | null = output,
  ) {
    return { Image, Format, ForeignUIDRange, Output, OutputDirectory };
  }
  const graph = { Images: [image("oci", "oci"), image("main", "none")], Tools: null as unknown };
  const commands: BuildCommands = {
    repart,
    async observeIds() {
      reads++;
      return native;
    },
    async run(command, args, cwd, capture) {
      assert.equal(cwd, spec.etc);
      if (command === repart) {
        assert.deepEqual(args.slice(0, 8), [
          "render",
          "--from",
          spec.etc,
          "--swap",
          "12G",
          "--preserve",
          "mkosi.toolkit/mkosi.extra",
          "--name",
        ]);
        assert.deepEqual(args.slice(9), spec.date ? ["--date", spec.date] : []);
        rendered = join(state, args[8]);
        await mkdir(rendered, { recursive: true });
        return `${rendered}\n`;
      }
      assert.equal(command, "mkosi");
      assert.equal(args[2], rendered);
      calls.push({ args, capture });
      if (capture) return JSON.stringify(graph);
      for (const artifact of graph.Images) {
        if (artifact.Format === "directory" && artifact.OutputDirectory) {
          await mkdir(join(artifact.OutputDirectory, artifact.Output), { recursive: true });
        }
      }
      return "";
    },
  };
  return { spec, commands, state, output, calls, graph, image, reads: () => reads };
}

for (const variant of ["console", "desktop-tree", "oci", "custom-dir"]) {
  void test(`reads back ${variant} output and preserves argv`, async (t) => {
    const f = await fixture(t);
    const { spec, commands, graph, image, output } = f;
    const flags =
      variant.startsWith("desktop") || variant === "console"
        ? ["--with-network=yes", "--profile=btrfs"]
        : [];
    spec.variant = variant;
    spec.date = "20261128";
    spec.nativeArgs = [
      "--profile=additional",
      "--output-directory",
      output,
      "--environment=VALUE=some spaces",
      "--dependency",
      "custom-dir",
    ];
    if (variant !== "oci" && variant !== "custom-dir")
      graph.Images.unshift(image(variant, "directory", "changed output"));
    graph.Images.unshift(image("custom-dir", "directory", "changed output custom"));
    const result = await buildVariant(spec, commands);
    assert.deepEqual(
      result,
      variant === "oci"
        ? { outputDir: output }
        : {
            outputDir: output,
            tree: join(
              output,
              variant === "custom-dir" ? "changed output custom" : "changed output",
            ),
          },
    );
    const [summary, build] = f.calls;
    assert.deepEqual(summary, { args: [...build.args, "--json", "summary"], capture: true });
    assert.deepEqual(build, {
      args: [
        "-f",
        "-C",
        build.args[2],
        "--dependency",
        variant,
        ...flags,
        "--repart-offline=yes",
        ...spec.nativeArgs,
      ],
      capture: false,
    });
    assert.equal(f.reads(), 1);
    assert.deepEqual(await readdir(f.state), []);
    assert.deepEqual((await readdir(join(spec.work, "var"))).sort(), [
      "cache",
      "output",
      "package-cache",
      "tmp",
    ]);
  });
}

for (const [kind, ids] of [
  ["real UID", { ...native, ids: [1000, 0, 0, 0] }],
  ["effective UID", { ...native, ids: [0, 1000, 0, 0] }],
  ["real GID", { ...native, ids: [0, 0, 1000, 0] }],
  ["effective GID", { ...native, ids: [0, 0, 0, 1000] }],
  ["UID namespace", { ...native, uidMap: "0 1000 1" }],
  ["GID namespace", { ...native, gidMap: "0 1000 1" }],
] as const) {
  void test(`rejects non-native ${kind} before executing any image`, async (t) => {
    const { spec, commands, graph, image, calls, state } = await fixture(t);
    graph.Images.unshift(image("custom-dir", "directory"));
    commands.observeIds = async () => ids;
    await assert.rejects(buildVariant(spec, commands), /require native root/);
    assert.equal(calls.length, 1);
    assert.deepEqual(await readdir(state), []);
  });
}

void test("refuses a foreign range even if the selected image is OCI or a native directory", async (t) => {
  const { spec, commands, graph, image, calls, state } = await fixture(t);
  graph.Images.unshift(image("console", "directory"), image("extra", "directory", "extra", true));
  for (const variant of ["oci", "console"]) {
    await assert.rejects(buildVariant({ ...spec, variant }, commands), /ForeignUIDRange=no/);
  }
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.capture));
  assert.deepEqual(await readdir(state), []);
});

void test("does not report a tree when successful mkosi did not write a directory", async (t) => {
  const { spec, commands, graph, image, calls, state } = await fixture(t);
  graph.Images.unshift(image("console", "directory"));
  const run = commands.run;
  commands.run = (command, args, cwd, capture) =>
    capture ? run(command, args, cwd, capture) : Promise.resolve("");
  await assert.rejects(
    buildVariant({ ...spec, variant: "console" }, commands),
    /did not produce configured directory output/,
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(await readdir(state), []);
});

void test("cleans only the requested render if the renderer lies or fails", async (t) => {
  const { spec, commands, state } = await fixture(t);
  await mkdir(state);
  await mkdir(join(state, "other-render"));
  const run = commands.run;
  for (const rendererFails of [false, true]) {
    commands.run = async (command, args, cwd, capture) => {
      assert.equal(command, commands.repart);
      await run(command, args, cwd, capture);
      if (rendererFails) throw new Error("renderer failed");
      return `${spec.etc}\n`;
    };
    await assert.rejects(buildVariant(spec, commands), /requested scratch|renderer failed/);
    assert.equal(await readFile(join(spec.etc, "mkosi.conf"), "utf8"), "original");
    assert.deepEqual(await readdir(state), ["other-render"]);
  }
});
