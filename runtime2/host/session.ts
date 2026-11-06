import { Effect } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { type Binding } from "../core/binding.ts";
import { openSession, type Session } from "../core/session.ts";
import { type Initializer } from "../core/workspace.ts";

/** A new scoped engine per call: no singleton handler context or implicit domain init. */
export const withSession = <A, E, R>(
  binding: Binding,
  run: (session: Session) => Effect.Effect<A, E, R>,
  options: { readonly init?: readonly Initializer[]; readonly journal?: string } = {},
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const session = yield* openSession({ binding, ...options });
      return yield* run(session);
    }),
  ).pipe(Effect.provide(WorkflowEngine.layerMemory));
