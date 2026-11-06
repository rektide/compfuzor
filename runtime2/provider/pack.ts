#!/usr/bin/env node
import { Effect, Schema } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { readFile, realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { AbsolutePath } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { bundleProvider } from "./retained.ts";

const Spec = Schema.Struct({
  source: AbsolutePath,
  destination: AbsolutePath,
  node: AbsolutePath,
  modules: Schema.Record(Schema.String, AbsolutePath),
  assets: Schema.optional(Schema.Record(Schema.String, AbsolutePath)),
});
export const packMain = Effect.fn("provider.packCLI")(function* (file?: string) {
  if (!file)
    return yield* fault(
      "provider",
      "spec-required",
      "pack.ts SPEC.json: {source,destination,node,modules,assets?}; all paths explicit and absolute",
    );
  const spec = yield* io(
    "provider",
    "read-spec",
    async () => JSON.parse(await readFile(file, "utf8")) as unknown,
  ).pipe(Effect.flatMap((value) => decode(Spec, value)));
  const descriptor = yield* bundleProvider(spec);
  yield* Effect.sync(() =>
    console.log(
      JSON.stringify(
        {
          provider: descriptor.provider,
          entry: descriptor.entry,
          modules: descriptor.modules,
          files: descriptor.files.length,
          inputs: descriptor.baseline.length,
          guarantee: descriptor.guarantee,
        },
        null,
        2,
      ),
    ),
  );
});
if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(packMain(process.argv[2]));
  });
