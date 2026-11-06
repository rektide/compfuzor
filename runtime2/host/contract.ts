import { Effect, Predicate, Schema } from "effect";
import { Invocation } from "../core/program.ts";
import { type Binding } from "../core/binding.ts";
import { decode, fault } from "../core/fault.ts";
import { type Initializer } from "../core/workspace.ts";
import { type Catalog, type Membership } from "../discovery/catalog.ts";

export const capabilities = [
  "native-program/v2",
  "config-candidates/v1",
  "material-package/v1",
  "host-modules/v2",
] as const;
export const runtimeIdentity = {
  abi: "runtime2/native-host-v2" as const,
  invocation: Invocation,
  effect: Effect.runFork,
};

export interface Contribution {
  readonly members: readonly Membership[];
  readonly init?: readonly Initializer[];
}
export interface ExtensionContext {
  readonly catalog: Catalog;
  readonly binding: Binding;
}
export interface Extension {
  readonly id: string;
  readonly runtime: typeof runtimeIdentity;
  readonly requires: readonly string[];
  readonly resources?: readonly string[];
  readonly register: (
    context: ExtensionContext,
  ) => Effect.Effect<Contribution, unknown, import("effect").Scope.Scope>;
}
const Contract = Schema.Struct({
  id: Schema.String,
  runtime: Schema.Struct({
    abi: Schema.String,
    invocation: Schema.Unknown,
    effect: Schema.Unknown,
  }),
  requires: Schema.Array(Schema.String),
  resources: Schema.optional(Schema.Array(Schema.String)),
  register: Schema.declare((value): value is Extension["register"] => Predicate.isFunction(value)),
});

/** Imports are trusted code. Check BEFORE registration/acquisition, not before JS evaluation. */
export const checkExtension = Effect.fn("host.checkExtension")(function* (raw: unknown) {
  const extension = yield* decode(Contract, raw);
  if (
    extension.runtime.abi !== runtimeIdentity.abi ||
    extension.runtime.invocation !== Invocation ||
    extension.runtime.effect !== Effect.runFork
  )
    return yield* fault("module", "runtime-identity", extension.id);
  const unavailable = extension.requires.filter(
    (item) => !capabilities.includes(item as (typeof capabilities)[number]),
  );
  if (unavailable.length)
    return yield* fault("module", "missing-capability", unavailable.join(", "));
  return extension as Extension;
});
