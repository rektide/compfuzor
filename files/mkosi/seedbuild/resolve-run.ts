#!/usr/bin/env node
import { realpath } from "node:fs/promises";

if (process.argv[1]) {
  realpath(process.argv[1])
    .then(async (entry) => {
      if (entry !== import.meta.filename) return;
      const args = process.argv.slice(2);
      if (args.length !== 3) throw new Error("usage: resolve-run.ts RUN PINS PROFILE");
      const { resolveRun } = await import("./resolve.ts");
      await resolveRun(args[0], args[1], args[2]);
    })
    .catch((error: Error) => {
      console.error(`seedbuild resolve: ${error.message}`);
      process.exitCode = 1;
    });
}
