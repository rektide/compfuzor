import { Effect } from "effect";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { io } from "../core/fault.ts";
import { snapshot, verifySnapshot } from "../files/snapshot.ts";
import { checkExtension } from "../host/contract.ts";
export type { Extension, ExtensionContext } from "../host/contract.ts";

/** Import executes trusted JS. Observation is of the entry, not its transitive closure. */
export const loadExtension = Effect.fn("discovery.loadExtension")(function* (filename: string) {
  const observed = yield* snapshot(path.resolve(filename));
  const url = pathToFileURL(observed.path);
  url.searchParams.set("runtime2-revision", observed.digest);
  const module = yield* io(
    "discovery",
    "import",
    () => import(url.href) as Promise<{ extension?: unknown }>,
  );
  yield* verifySnapshot(observed);
  const extension = yield* checkExtension(module.extension);
  return { extension, observation: observed, verify: verifySnapshot(observed) };
});
