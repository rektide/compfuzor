#!/usr/bin/env node
import { Effect } from "effect";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { readFile, realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Binding } from "../core/binding.ts";
import { Schema } from "effect";
import { decode, fault, io } from "../core/fault.ts";
import { SelectionSpec, selectProvider, runSelected } from "./selection.ts";

const Spec = Schema.Struct({ selection: SelectionSpec, execution: Binding });
const choose = Effect.fn("provider.chooseCLI")(function* (
  file: string | undefined,
  args: readonly string[],
) {
  if (!file)
    return yield* fault(
      "provider",
      "selection-spec-required",
      "choose.ts SPEC.json [host arguments...]",
    );
  const spec = yield* io(
    "provider",
    "read-selection",
    async () => JSON.parse(await readFile(file, "utf8")) as unknown,
  ).pipe(Effect.flatMap((raw) => decode(Spec, raw)));
  const selected = yield* selectProvider(spec.selection, spec.execution);
  const result = yield* runSelected(selected, spec.execution, args);
  yield* Effect.sync(() => {
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
    process.exitCode = result.code;
  });
});
if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(choose(process.argv[2], process.argv.slice(3)));
  });
