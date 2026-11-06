import { Effect, Predicate, Schema } from "effect";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { type Binding } from "../core/binding.ts";
import { type Fault, decode, io } from "../core/fault.ts";
import { snapshot, verifySnapshot } from "../files/snapshot.ts";
import { type Catalog, Membership } from "./catalog.ts";

export interface ExtensionContext {
  readonly catalog: Catalog;
  readonly binding: Binding;
}
export interface Extension {
  readonly abi: "runtime2/extension-v1";
  readonly register: (context: ExtensionContext) => Effect.Effect<readonly Membership[], Fault>;
}
const ExtensionSchema = Schema.Struct({
  abi: Schema.Literal("runtime2/extension-v1"),
  register: Schema.declare((value): value is Extension["register"] => Predicate.isFunction(value)),
});

/** Import executes trusted JS. Observation is of the entry, not its transitive closure. */
export const loadExtension = Effect.fn("discovery.loadExtension")(function* (
  filename: string,
  context: ExtensionContext,
) {
  const observed = yield* snapshot(path.resolve(filename));
  const url = pathToFileURL(observed.path);
  url.searchParams.set("runtime2-revision", observed.digest);
  const module = yield* io(
    "discovery",
    "import",
    () => import(url.href) as Promise<{ extension?: unknown }>,
  );
  yield* verifySnapshot(observed);
  const extension = yield* decode(ExtensionSchema, module.extension);
  const members = yield* extension
    .register(context)
    .pipe(Effect.flatMap((input) => decode(Schema.Array(Membership), input)));
  return { members, observation: observed, verify: verifySnapshot(observed) };
});
