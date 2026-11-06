import { Effect, Schema } from "effect";
import path from "node:path";
import { admitted, Invocation, offers, program, protocol, occurrenceKey } from "../core/program.ts";
import { fault } from "../core/fault.ts";
import { Artifact, Materials } from "../materials/artifact.ts";
import { type Resource, type BoundResource, bindResource } from "./resource.ts";
import { assemble, prepare } from "./transaction.ts";
import { type Binding } from "../core/binding.ts";
import { inspectCandidate } from "./recovery.ts";

export const ConfigCandidates = protocol<{
  readonly resource: Resource;
  readonly bind: (binding: Binding, recipes?: readonly string[]) => ReturnType<typeof bindResource>;
  readonly prepare: (
    bound: BoundResource,
    scratch: string,
    producer: string,
  ) => ReturnType<typeof prepare>;
  readonly inspect: typeof inspectCandidate;
}>("compfuzor/config/candidates/v1");
const Request = Schema.Struct({ recipes: Schema.Array(Schema.String) });
const Bound = Schema.Struct({
  recipes: Schema.Array(Schema.String),
  outputs: Schema.Record(Schema.String, Schema.String),
});
export const ConfigResult = Schema.Struct({
  resource: Schema.String,
  transaction: Schema.String,
  state: Schema.Literal("committed"),
  artifacts: Schema.Array(Artifact),
  guarantee: Schema.Literal("ordinary-failure-rollback/no-crash-atomicity"),
});

/** Independent native resources get independent public identities and namespaces. */
const implementation = Symbol("config/assemble/v1");
export function operations(resource: Resource) {
  return program({
    implementation,
    id: `${resource.id}/assemble`,
    description: `Assemble ${resource.id} as one CONFIG candidate transaction`,
    tags: ["config", "assembly"],
    request: Request,
    admission: Bound,
    result: ConfigResult,
    protocols: offers([
      [
        ConfigCandidates,
        {
          resource,
          bind: (binding: Binding, recipes?: readonly string[]) =>
            bindResource(resource, binding, recipes),
          prepare,
          inspect: inspectCandidate,
        },
      ],
      [Materials, { description: "Committed selected CONFIG outputs" }],
    ]),
    admit: (request, context) =>
      Effect.gen(function* () {
        const selected = request.recipes.length
          ? request.recipes
          : resource.recipes.map((recipe) => recipe.id);
        if (selected.some((id) => !resource.recipes.some((recipe) => recipe.id === id)))
          return yield* fault("config", "unknown-recipe", selected.join(","));
        const bound = yield* bindResource(resource, context.binding, selected);
        return admitted(
          {
            recipes: selected,
            outputs: Object.fromEntries(
              bound.recipes.map((item) => [item.recipe.id, item.destination]),
            ),
          },
          {
            claims: [
              "private-candidates",
              "trusted-native-validators",
              "selected-output-publication",
            ],
            conditions: selected.map((id) => ({
              id,
              state: "deferred" as const,
              description: "Observe inputs and validate complete candidates at execution",
            })),
            verify: Effect.forEach(bound.recipes, (item) => importVerify(item.output)).pipe(
              Effect.asVoid,
            ),
          },
        );
      }),
    body: (input) =>
      Effect.gen(function* () {
        const current = yield* Invocation;
        // Binding is sealed, but live output snapshots are captured at this domain frontier.
        const bound = yield* bindResource(resource, current.binding, input.recipes);
        if (bound.recipes.some((item) => input.outputs[item.recipe.id] !== item.destination))
          return yield* fault("config", "redirected-output", resource.id);
        const result = yield* assemble(
          bound,
          path.join(current.binding.target.root, ".runtime2/candidates"),
          occurrenceKey(current),
        );
        yield* current.evidence("config-committed", {
          resource: result.resource,
          transaction: result.transaction,
          artifacts: result.artifacts.map(({ name, digest }) => ({ name, digest })),
        });
        return result;
      }),
  });
}
import { verifySnapshot as importVerify } from "../files/snapshot.ts";
