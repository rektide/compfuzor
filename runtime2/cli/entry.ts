#!/usr/bin/env node
import { Effect } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { main } from "./main.ts";

if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(
        Effect.scoped(main(process.argv.slice(2))).pipe(
          Effect.tapError((error) => Effect.sync(() => console.error(error))),
        ),
      );
  });
