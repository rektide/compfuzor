#!/usr/bin/env node
import { Effect } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { mkdir, writeFile, mkdtemp, realpath } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type Binding } from "../core/binding.ts";
import { io, decode } from "../core/fault.ts";
import { assembleHost } from "../host/assembly.ts";
import { extension } from "../components/module.ts";
import { ImageResult } from "../components/programs.ts";

export const fixture = async (root: string, profile = "release") => {
  const workload = path.join(root, "project");
  await mkdir(path.join(workload, "components"), { recursive: true });
  await writeFile(
    path.join(workload, "project.json"),
    JSON.stringify({
      selected: ["web"],
      profile,
      profiles: { release: { greeting: "built from project config", optimize: true } },
      image: { directory: "offline-image", audience: "system", account: "root" },
    }),
  );
  for (const [name, dependencies] of [
    ["database", []],
    ["web", ["database"]],
    ["unused", []],
  ] as const) {
    await writeFile(
      path.join(workload, "components", `${name}.component.json`),
      JSON.stringify({
        name,
        source: `components/${name}.c`,
        dependencies,
        message: `native ${name}`,
      }),
    );
    await writeFile(
      path.join(workload, "components", `${name}.c`),
      "#include <stdio.h>\nint main(int argc, char **argv) { if (argc != 2) return 2; FILE *f = fopen(argv[1], \"r\"); if (!f) return 3; puts(MESSAGE); int c; while ((c = fgetc(f)) != EOF) putchar(c); fclose(f); putchar('\\n'); return 0; }\n",
    );
  }
  const staging = path.join(root, "staging");
  await mkdir(staging);
  const binding: Binding = {
    provider: {
      id: "editable-components",
      revision: "unretained",
      root: path.resolve("runtime2"),
      protocol: "runtime2/native-v2",
      resources: {},
    },
    workload: { id: "independent-project", root: workload },
    target: { id: "component-staging", root: staging },
    execution: {
      kind: "local",
      cwd: staging,
      env: { PATH: "/usr/bin:/bin", LANG: "C.UTF-8", HOME: root },
      tools: {
        cc: "/usr/bin/cc",
        node: process.execPath,
        sh: "/bin/sh",
        "unit-validator": "/usr/bin/systemd-analyze",
      },
    },
  };
  return binding;
};
export const demo = Effect.fn("components.demo")(function* () {
  const root = yield* io("example", "root", () => mkdtemp("/tmp/opencode/runtime2-components-"));
  const binding = yield* io("example", "fixture", () => fixture(root));
  const host = yield* assembleHost(binding, [extension]);
  const result = yield* host.withSession(
    (session) =>
      host.catalog.admit(session, "components/compose-image", []).pipe(
        Effect.flatMap((ticket) => ticket.execute),
        Effect.flatMap((value) => decode(ImageResult, value)),
      ),
    path.join(root, "history.jsonl"),
  );
  yield* io("example", "retain", () =>
    writeFile(path.join(root, "result.json"), `${JSON.stringify(result, null, 2)}\n`),
  );
  return {
    root,
    image: result.image,
    components: result.products.map((product) => ({
      name: product.name,
      workload: product.workload,
      output: product.output,
    })),
    validation: result.validation,
    activation: result.activation,
  };
});
if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(
        Effect.scoped(demo()).pipe(
          Effect.tap((result) => Effect.sync(() => console.log(JSON.stringify(result, null, 2)))),
        ),
      );
  });
