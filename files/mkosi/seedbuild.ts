#!/usr/bin/env node
import { realpath } from "node:fs/promises";

if (process.argv[1]) {
  void realpath(process.argv[1]).then(async (entry) => {
    if (entry !== import.meta.filename) return;
    const { main } = await import("./seedbuild/cli.ts");
    process.exitCode = main(process.argv.slice(2));
  });
}
