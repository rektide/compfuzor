#!/usr/bin/env node
import { realpath, mkdtemp } from "node:fs/promises";
import { pathToFileURL, fileURLToPath } from "node:url";
import { Effect } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { main } from "../cli/main.ts";

/** Direct executable entry and central CLI deliberately share the SAME boundary. */
if (process.argv[1]) {
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(
        Effect.scoped(
          Effect.gen(function* () {
            const args = process.argv.slice(2);
            const target = args.includes("--target")
              ? []
              : ["--target", yield* Effect.promise(() => mkdtemp("/tmp/opencode/runtime2-demo-"))];
            yield* main([
              "invoke",
              "workshop/demo",
              "null",
              "--module",
              fileURLToPath(new URL("./workshop-host.ts", import.meta.url)),
              ...target,
              ...args,
            ]);
          }),
        ),
      );
  });
}
