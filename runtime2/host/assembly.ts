import { Effect, Schema } from "effect";
import { type Binding } from "../core/binding.ts";
import { type Initializer } from "../core/workspace.ts";
import { type Session } from "../core/session.ts";
import { decode, fault } from "../core/fault.ts";
import { Catalog, Membership } from "../discovery/catalog.ts";
import { type Extension, checkExtension } from "./contract.ts";
import { withSession } from "./session.ts";
import { AbsolutePath } from "../core/binding.ts";
import { snapshot } from "../files/snapshot.ts";

export const assembleHost = Effect.fn("host.assemble")(function* (
  binding: Binding,
  modules: readonly Extension[],
) {
  let active = true;
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      active = false;
    }),
  );
  const catalog = new Catalog(() => active);
  const members: Membership[] = [];
  const init: Initializer[] = [];
  const seen = new Set<string>();
  // Validate every module's contract before any module acquires services.
  const checked = yield* Effect.forEach(modules, checkExtension);
  for (const module of checked) {
    if (seen.has(module.id)) return yield* fault("host", "duplicate-module", module.id);
    seen.add(module.id);
    for (const key of module.resources ?? []) {
      const file = yield* decode(AbsolutePath, binding.provider.resources[key]);
      const observed = yield* snapshot(file);
      if (!observed.exists)
        return yield* fault("module", "missing-resource", `${module.id}: ${key}`);
    }
  }
  for (const module of checked) {
    const contribution = yield* module.register({ catalog, binding });
    members.push(...(yield* decode(Schema.Array(Membership), contribution.members)));
    init.push(...(contribution.init ?? []));
  }
  const ids = new Set<string>();
  for (const member of members) {
    if (ids.has(member.id)) return yield* fault("host", "duplicate-member", member.id);
    if (!catalog.definitions.has(member.operation))
      return yield* fault("host", "unknown-operation", member.operation);
    ids.add(member.id);
  }
  return {
    binding,
    catalog,
    members,
    withSession: <A, E, R>(run: (session: Session) => Effect.Effect<A, E, R>, journal?: string) =>
      Effect.suspend(() =>
        active
          ? withSession(binding, run, { init, journal })
          : Effect.fail(fault("host", "host-closed", binding.target.id)),
      ),
  };
});
