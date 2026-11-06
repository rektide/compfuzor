import { Context, Effect, Layer, Schema } from "effect";
import { open, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { AbsolutePath, within } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { Snapshot, snapshot, verifySnapshot } from "../files/snapshot.ts";
import { ImageAddress } from "../images/target.ts";

export const Name = Schema.String.check(
  Schema.makeFilter<string>(
    (value) => /^[a-z][a-z0-9-]*$/.test(value) || "Expected a component name",
  ),
);
export const Project = Schema.Struct({
  selected: Schema.Array(Name),
  profile: Schema.String,
  profiles: Schema.Record(
    Schema.String,
    Schema.Struct({ greeting: Schema.String, optimize: Schema.Boolean }),
  ),
  image: Schema.Struct({
    directory: Schema.String,
    audience: Schema.Literals(["system", "user"]),
    account: ImageAddress.fields.account,
  }),
});
export const Component = Schema.Struct({
  name: Name,
  source: Schema.String,
  dependencies: Schema.Array(Name),
  message: Schema.String,
});
export const PlannedComponent = Schema.Struct({
  ...Component.fields,
  source: Snapshot,
  declaration: Snapshot,
});
export const ComponentPlan = Schema.Struct({
  project: Project,
  projectObservation: Snapshot,
  components: Schema.Array(PlannedComponent),
  discovered: Schema.Array(Name),
  root: AbsolutePath,
});
export type ComponentPlan = typeof ComponentPlan.Type;
export class ProjectIssue extends Schema.TaggedError<ProjectIssue>()("ProjectIssue", {
  reason: Schema.Literals(["unknown-component", "duplicate", "dependency-cycle", "closed"]),
  detail: Schema.String,
}) {}
export class UnknownProfile extends Schema.TaggedError<UnknownProfile>()("UnknownProfile", {
  name: Schema.String,
}) {}
export const Profile = Schema.Struct({ greeting: Schema.String, optimize: Schema.Boolean });

export class Repository extends Context.Service<
  Repository,
  {
    readonly project: typeof Project.Type;
    readonly root: string;
    readonly plan: (
      selected: readonly string[],
    ) => Effect.Effect<ComponentPlan, ProjectIssue | import("../core/fault.ts").Fault>;
    readonly profile: (
      name: string,
    ) => Effect.Effect<typeof Profile.Type, UnknownProfile | ProjectIssue>;
  }
>()("runtime2/components/Repository") {}

/** A real scoped handle keeps the configuration observation and service lifetime explicit. */
export const repositoryLayer = (root: string) =>
  Layer.effect(
    Repository,
    Effect.gen(function* () {
      const file = path.join(root, "project.json");
      const observed = yield* snapshot(file);
      const handle = yield* Effect.acquireRelease(
        io("components", "open-project", () => open(file, "r")),
        (handle) => Effect.promise(() => handle.close()),
      );
      const project = yield* io(
        "components",
        "read-project",
        async () => JSON.parse(await handle.readFile("utf8")) as unknown,
      ).pipe(Effect.flatMap((raw) => decode(Project, raw)));
      yield* verifySnapshot(observed);
      let active = true;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          active = false;
        }),
      );
      const live = Effect.suspend(() =>
        active ? Effect.void : Effect.fail(new ProjectIssue({ reason: "closed", detail: root })),
      );
      const plan = Effect.fn("components.plan")(function* (selected: readonly string[]) {
        yield* live;
        yield* verifySnapshot(observed);
        const directory = path.join(root, "components");
        const files = (yield* io("components", "discover", () => readdir(directory)))
          .filter((file) => file.endsWith(".component.json"))
          .sort();
        const discovered = new Map<string, typeof PlannedComponent.Type>();
        for (const file of files) {
          const declaration = yield* snapshot(path.join(directory, file));
          const raw = yield* io(
            "components",
            "read-declaration",
            async () => JSON.parse(await readFile(declaration.path, "utf8")) as unknown,
          );
          const spec = yield* decode(Component, raw);
          if (discovered.has(spec.name))
            return yield* new ProjectIssue({ reason: "duplicate", detail: spec.name });
          const source = yield* snapshot(within(root, spec.source));
          if (!source.exists || source.kind !== "file")
            return yield* fault("components", "missing-source", source.path);
          yield* verifySnapshot(declaration);
          discovered.set(spec.name, { ...spec, source, declaration });
        }
        const ordered: (typeof PlannedComponent.Type)[] = [];
        const visiting = new Set<string>();
        const done = new Set<string>();
        const visit = (name: string): void => {
          if (done.has(name)) return;
          if (visiting.has(name))
            throw new ProjectIssue({ reason: "dependency-cycle", detail: name });
          const spec = discovered.get(name);
          if (!spec) throw new ProjectIssue({ reason: "unknown-component", detail: name });
          visiting.add(name);
          for (const dependency of spec.dependencies) visit(dependency);
          visiting.delete(name);
          done.add(name);
          ordered.push(spec);
        };
        yield* Effect.try({
          try: () => {
            for (const name of selected.length ? selected : project.selected) visit(name);
          },
          catch: (cause) => cause as ProjectIssue,
        });
        return {
          project,
          projectObservation: observed,
          root,
          components: ordered,
          discovered: [...discovered.keys()],
        };
      });
      return Repository.of({
        project,
        root,
        plan,
        profile: (name) =>
          live.pipe(
            Effect.andThen(
              Effect.suspend(() =>
                project.profiles[name]
                  ? Effect.succeed(project.profiles[name])
                  : Effect.fail(new UnknownProfile({ name })),
              ),
            ),
          ),
      });
    }),
  );

export const verifyPlan = (plan: ComponentPlan) =>
  Effect.forEach(
    [
      plan.projectObservation,
      ...plan.components.flatMap((spec) => [spec.declaration, spec.source]),
    ],
    verifySnapshot,
  ).pipe(Effect.asVoid);
