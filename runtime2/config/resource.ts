import { Effect, Schema } from "effect";
import { readFile } from "node:fs/promises";
import { type Binding, within } from "../core/binding.ts";
import { type Fault, io, decode } from "../core/fault.ts";
import { type Artifact, verifyArtifact } from "../materials/artifact.ts";
import { type Snapshot, snapshot, verifySnapshot } from "../files/snapshot.ts";

export interface InputValue {
  readonly id: string;
  readonly text: string;
  readonly verify: Effect.Effect<void, Fault>;
  readonly source: string;
}
export interface Input {
  readonly id: string;
  readonly read: Effect.Effect<InputValue, Fault>;
}
export const text = (id: string, content: string): Input => ({
  id,
  read: Effect.succeed({ id, text: content, source: "native", verify: Effect.void }),
});
export const file = (id: string, pathname: string): Input => ({
  id,
  read: Effect.gen(function* () {
    const observed = yield* snapshot(pathname);
    const content = yield* io("config", "read-input", () => readFile(observed.path, "utf8"));
    yield* verifySnapshot(observed);
    return { id, text: content, source: pathname, verify: verifySnapshot(observed) };
  }),
});
export const material = (id: string, artifact: Artifact): Input => ({
  id,
  read: Effect.gen(function* () {
    yield* verifyArtifact(artifact);
    const content = yield* io("config", "read-material", () => readFile(artifact.path, "utf8"));
    return {
      id,
      text: content,
      source: `${artifact.producer}:${artifact.name}`,
      verify: verifyArtifact(artifact),
    };
  }),
});

export interface ProcessorContext {
  readonly binding: Binding;
  readonly inputs: readonly InputValue[];
}
export type Processor = (context: ProcessorContext) => Effect.Effect<string, Fault>;
export type Validator = (
  candidate: string,
  context: ProcessorContext,
) => Effect.Effect<void, Fault>;
export interface Recipe {
  readonly id: string;
  readonly output: string;
  readonly mode?: number;
  readonly inputs:
    | readonly Input[]
    | ((binding: Binding) => Effect.Effect<readonly Input[], Fault>);
  readonly process: Processor;
  readonly validators?: readonly Validator[];
}
export interface CandidateView {
  readonly resource: string;
  readonly files: ReadonlyMap<
    string,
    { readonly path: string; readonly text: string; readonly destination: string }
  >;
}
export type CandidateHook = (view: CandidateView) => Effect.Effect<void, Fault>;
export interface Resource {
  readonly id: string;
  readonly recipes: readonly Recipe[];
  readonly validate?: CandidateHook;
}
export const resource = (value: Resource): Resource => value;
export const concat: Processor = ({ inputs }) =>
  Effect.succeed(inputs.map((input) => input.text).join("\n"));
export const jsonObject: Processor = ({ inputs }) =>
  Effect.gen(function* () {
    const values = yield* Effect.forEach(inputs, (input) =>
      io("config", "json-parse", async () => JSON.parse(input.text) as unknown).pipe(
        Effect.flatMap((raw) => decode(Schema.JsonObject, raw)),
      ),
    );
    return `${JSON.stringify(Object.assign({}, ...values), null, 2)}\n`;
  });

export interface BoundRecipe {
  readonly recipe: Recipe;
  readonly destination: string;
  readonly output: Snapshot;
}
export interface BoundResource {
  readonly resource: Resource;
  readonly binding: Binding;
  readonly recipes: readonly BoundRecipe[];
}
export const bindResource = Effect.fn("config.bindResource")(function* (
  selected: Resource,
  binding: Binding,
  recipes?: readonly string[],
) {
  const chosen = selected.recipes.filter((recipe) => !recipes || recipes.includes(recipe.id));
  const bound: BoundRecipe[] = [];
  for (const recipe of chosen) {
    const destination = within(binding.target.root, recipe.output);
    bound.push({ recipe, destination, output: yield* snapshot(destination) });
  }
  return {
    resource: selected,
    binding: structuredClone(binding),
    recipes: bound,
  } satisfies BoundResource;
});
