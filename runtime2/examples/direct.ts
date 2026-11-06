#!/usr/bin/env node
import { realpath } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { NodeRuntime } from "@effect/platform-node";
import { main } from "../cli/main.ts";

/** Direct executable entry and central CLI deliberately share the SAME boundary. */
if (process.argv[1]) {
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(main(["demo", ...process.argv.slice(2)]));
  });
}
