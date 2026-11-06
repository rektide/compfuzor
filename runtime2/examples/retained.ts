#!/usr/bin/env node
import { Effect } from "effect";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { mkdtemp, writeFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bundleProvider } from "../provider/retained.ts";
import { io } from "../core/fault.ts";
import { checkedProcess } from "../execution/process.ts";
import { fixture } from "./components.ts";

export const deliveryDemo = Effect.fn("examples.retained")(function* () {
  const root = yield* io("example", "root", () => mkdtemp("/tmp/opencode/runtime2-retained-"));
  const source = fileURLToPath(new URL("../", import.meta.url));
  const notice = path.join(root, "notice.txt");
  yield* io("example", "notice", () =>
    writeFile(notice, "A declared retained provider resource\n"),
  );
  const descriptor = yield* bundleProvider({
    source,
    destination: path.join(root, "provider"),
    node: process.execPath,
    modules: {
      "native:components": path.join(source, "components/module.ts"),
      "native:workshop": path.join(source, "examples/workshop-host.ts"),
      "native:asset": path.join(source, "examples/asset.ts"),
    },
    assets: { notice },
  });
  const binding = yield* io("example", "workload", () => fixture(path.join(root, "workload")));
  const selected = {
    ...binding,
    execution: {
      ...binding.execution,
      tools: { provider: path.join(descriptor.provider.root, "runtime2") },
    },
  };
  const result = yield* checkedProcess(selected, {
    tool: "provider",
    args: [
      "invoke",
      "components/compose-image",
      "[]",
      "--target",
      binding.target.root,
      "--workload",
      binding.workload!.root,
      "--module",
      "native:components",
      "--tool",
      "unit-validator=/usr/bin/systemd-analyze",
    ],
  });
  yield* io("example", "result", () => writeFile(path.join(root, "result.json"), result.stdout));
  const workshop = yield* checkedProcess(selected, {
    tool: "provider",
    args: [
      "invoke",
      "workshop/demo",
      "null",
      "--target",
      path.join(root, "other-workload"),
      "--module",
      "native:workshop",
    ],
  });
  yield* io("example", "workshop", () =>
    writeFile(path.join(root, "workshop.json"), workshop.stdout),
  );
  return {
    root,
    provider: descriptor.provider,
    files: descriptor.files.length,
    inputs: descriptor.baseline.length,
    modules: descriptor.modules,
    imageResult: path.join(root, "result.json"),
    workshopResult: path.join(root, "workshop.json"),
    guarantee: descriptor.guarantee,
  };
});
if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(
        deliveryDemo().pipe(
          Effect.tap((result) => Effect.sync(() => console.log(JSON.stringify(result, null, 2)))),
        ),
      );
  });
