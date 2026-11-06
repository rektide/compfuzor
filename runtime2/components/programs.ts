import { Effect, Schema } from "effect";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { admitted, Invocation, occurrenceKey, program } from "../core/program.ts";
import { io, fault, decode } from "../core/fault.ts";
import { within } from "../core/binding.ts";
import { operations, ConfigResult } from "../config/operations.ts";
import { resource, file, text, concat } from "../config/resource.ts";
import { compileConfigured, BuildResult } from "../builds/c.ts";
import { Artifact } from "../materials/artifact.ts";
import { pack, unpack, PackageEntry } from "../materials/package.ts";
import { checkedProcess } from "../execution/process.ts";
import { ImageAddress, ImageTarget, unitDirectory, configDirectory } from "../images/target.ts";
import { verifySnapshot } from "../files/snapshot.ts";
import { verifyArtifact } from "../materials/artifact.ts";
import {
  Repository,
  ComponentPlan,
  PlannedComponent,
  Profile,
  ProjectIssue,
  UnknownProfile,
  verifyPlan,
} from "./repository.ts";

export const planComponents = program({
  id: "components/plan",
  description: "Discover native component declarations and close their dependency graph",
  request: Schema.Array(Schema.String),
  admission: ComponentPlan,
  result: ComponentPlan,
  error: ProjectIssue,
  admit: (selected) =>
    Effect.gen(function* () {
      const repository = yield* Repository;
      const plan = yield* repository.plan(selected);
      return admitted(plan, {
        verify: verifyPlan(plan),
        claims: ["read-only-component-graph", "no-static-tracing-of-child-bodies"],
      });
    }),
  body: (plan) => Effect.succeed(plan),
});
export const lookupProfile = program({
  id: "components/profile",
  description: "Typed imported domain lookup with recoverable missing-profile error",
  request: Schema.String,
  admission: Schema.String,
  result: Profile,
  error: Schema.Union([UnknownProfile, ProjectIssue]),
  admit: (name) => Effect.succeed(admitted(name)),
  body: (name) =>
    Effect.gen(function* () {
      return yield* (yield* Repository).profile(name);
    }),
});
const ChildRequest = Schema.Struct({
  spec: PlannedComponent,
  profile: Profile,
  image: ImageAddress,
  dependencies: Schema.Array(Artifact),
});
export const ComponentProduct = Schema.Struct({
  name: Schema.String,
  build: BuildResult,
  config: ConfigResult,
  entries: Schema.Array(PackageEntry),
  output: Schema.String,
  workload: Schema.String,
});

/** A stable definition is reused under many child workload bindings and repeated compositions. */
export const buildComponent = program({
  id: "components/build",
  description: "Construct, compile and package one late-bound native workload",
  request: ChildRequest,
  admission: ChildRequest,
  result: ComponentProduct,
  admit: (request) =>
    Effect.succeed(
      admitted(request, {
        verify: Effect.forEach(
          [request.spec.source, request.spec.declaration],
          verifySnapshot,
        ).pipe(Effect.andThen(Effect.forEach(request.dependencies, verifyArtifact)), Effect.asVoid),
        claims: ["local-compiler", "offline-service-material", "no-manager-activation"],
      }),
    ),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      const { spec, profile, image } = input;
      const configPath = `${configDirectory(image)}/${spec.name}.json`;
      const settings = {
        name: spec.name,
        message: spec.message,
        greeting: profile.greeting,
        dependencies: input.dependencies.map((artifact) => ({
          name: artifact.name,
          digest: artifact.digest,
        })),
      };
      const validateJSON = (candidate: string) =>
        io(
          "components",
          "json-validator",
          async () => JSON.parse(await readFile(candidate, "utf8")) as unknown,
        ).pipe(
          Effect.flatMap((value) => decode(Schema.JsonObject, value)),
          Effect.asVoid,
        );
      const config = operations(
        resource({
          id: `components/${spec.name}/material`,
          recipes: [
            {
              id: "source",
              output: "source.c",
              inputs: [file("source", spec.source.path)],
              process: concat,
            },
            {
              id: "header",
              output: "settings.h",
              inputs: [
                text(
                  "settings",
                  `#define MESSAGE ${JSON.stringify(`${profile.greeting}: ${spec.message}`)}\n`,
                ),
              ],
              process: concat,
            },
            {
              id: "settings",
              output: "settings.json",
              inputs: [text("settings", JSON.stringify(settings))],
              process: concat,
              validators: [validateJSON],
            },
            {
              id: "unit",
              output: `${spec.name}.service`,
              inputs: [
                text(
                  "unit",
                  `[Unit]\nDescription=Runtime2 component ${spec.name}\nDefaultDependencies=no\n${spec.dependencies.length ? `Requires=${spec.dependencies.map((name) => `${name}.service`).join(" ")}\nAfter=${spec.dependencies.map((name) => `${name}.service`).join(" ")}\n` : ""}\n[Service]\nType=oneshot\nUser=${image.account}\nExecStart=/usr/bin/${spec.name} /${configPath}\n`,
                ),
              ],
              process: concat,
            },
          ],
        }),
      );
      const producer = yield* current.calls.admit(config, { recipes: [] });
      const compiler = yield* current.calls.admit(compileConfigured, {
        config: producer.result,
        source: "source",
        header: "header",
        name: spec.name,
        flags: ["-Wall", "-Wextra", "-Werror", profile.optimize ? "-O2" : "-O0"],
      });
      const configured = yield* producer.execute;
      const built = yield* compiler.execute;
      const binary = built.products[0];
      const executed = yield* checkedProcess(
        {
          ...current.binding,
          execution: {
            ...current.binding.execution,
            tools: { ...current.binding.execution.tools, product: binary.path },
          },
        },
        {
          tool: "product",
          args: [configured.artifacts.find((artifact) => artifact.name === "settings")!.path],
        },
      );
      return {
        name: spec.name,
        build: built,
        config: configured,
        entries: [
          { artifact: binary, destination: `usr/bin/${spec.name}` },
          {
            artifact: configured.artifacts.find((artifact) => artifact.name === "settings")!,
            destination: configPath,
          },
          {
            artifact: configured.artifacts.find((artifact) => artifact.name === "unit")!,
            destination: `${unitDirectory(image)}/${spec.name}.service`,
          },
        ],
        output: executed.stdout.trim(),
        workload: current.binding.workload!.id,
      };
    }),
});

export const ImageResult = Schema.Struct({
  plan: ComponentPlan,
  profile: Profile,
  fallbackProfile: Schema.Boolean,
  image: ImageAddress,
  products: Schema.Array(ComponentProduct),
  package: Artifact,
  installed: Schema.Array(Artifact),
  validation: Schema.String,
  activation: Schema.Literal("not-requested"),
});
export const composeImage = program({
  id: "components/compose-image",
  description: "Config-fed late child workloads → typed native products → offline service image",
  request: Schema.Array(Schema.String),
  admission: Schema.Struct({ selected: Schema.Array(Schema.String), image: ImageAddress }),
  result: ImageResult,
  error: Schema.Union([ProjectIssue, UnknownProfile]),
  admit: (selected, context) =>
    Effect.gen(function* () {
      if (!context.binding.execution.tools.cc || !context.binding.execution.tools["unit-validator"])
        return yield* fault(
          "components",
          "missing-tools",
          "Bind cc and unit-validator before admitting image composition",
        );
      const image = yield* ImageTarget;
      if (image.audience !== "system")
        return yield* fault(
          "image",
          "unsupported-audience",
          "This builder validates system-audience units only; no user-manager profile is implemented",
        );
      return admitted(
        { selected, image },
        {
          conditions: [
            {
              id: "late-components",
              state: "deferred",
              description: "Discover dependency graph through repository service at execution",
            },
          ],
          claims: [
            "dynamic-child-workloads",
            "host-validation-of-offline-image",
            "no-live-manager",
          ],
        },
      );
    }),
  body: ({ selected, image }) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      if (image.architecture !== `${process.platform}/${process.arch}`)
        return yield* fault("image", "native-architecture-only", image.architecture);
      const plan = yield* current.calls.invoke(planComponents, selected);
      let fallbackProfile = false;
      const profile = yield* current.calls.invoke(lookupProfile, plan.project.profile).pipe(
        Effect.catchTag("UnknownProfile", (error) =>
          Effect.gen(function* () {
            fallbackProfile = true;
            yield* current.evidence("profile-fallback", {
              requested: error.name,
              choice: "explicit-native-default",
            });
            return { greeting: "fallback profile", optimize: false };
          }),
        ),
      );
      yield* verifyPlan(plan);
      const products: (typeof ComponentProduct.Type)[] = [];
      // Only now is the dependency closure known. Each child receives its own workload
      // and material address space while the execution environment stays the host.
      for (const spec of plan.components) {
        const child = {
          ...current.binding,
          workload: {
            id: `${current.binding.workload?.id ?? plan.root}/${spec.name}`,
            root: path.dirname(spec.source.path),
          },
          target: {
            id: `component/${spec.name}`,
            root: within(current.binding.target.root, `components/${spec.name}`),
          },
        };
        yield* io("components", "child-root", () => mkdir(child.target.root, { recursive: true }));
        const dependencies = spec.dependencies.map(
          (name) => products.find((product) => product.name === name)!.build.products[0],
        );
        products.push(
          yield* current.calls.invoke(
            buildComponent,
            { spec, profile, image, dependencies },
            { binding: child, label: spec.name },
          ),
        );
      }
      const entries = products.flatMap((product) => product.entries);
      const packaged = yield* current.calls.invoke(pack, {
        directory: "packages/components",
        entries,
      });
      yield* verifyPlan(plan);
      const installed = yield* current.calls.invoke(
        unpack,
        { manifest: packaged.manifest },
        { binding: { ...current.binding, target: { id: image.id, root: image.root } } },
      );
      // Local tool against an OFFLINE tree, no live manager socket or systemctl.
      const validation = yield* checkedProcess(current.binding, {
        tool: "unit-validator",
        args: [
          "--man=no",
          "--generators=false",
          `--root=${image.root}`,
          "verify",
          ...products.map((product) => `/${unitDirectory(image)}/${product.name}.service`),
        ],
      }).pipe(
        Effect.mapError((error) =>
          fault(
            "image",
            "validation-after-publication",
            error.message,
            "partial",
            "Offline material remains; no services were activated.",
          ),
        ),
      );
      yield* current.evidence("offline-image-validated", {
        image,
        producer: occurrenceKey(current),
        components: products.map((product) => product.name),
        activation: "not-requested",
      });
      return {
        plan,
        profile,
        fallbackProfile,
        image,
        products,
        package: packaged.manifest,
        installed: installed.installed,
        validation: validation.stderr.trim() || "systemd-analyze verify: accepted",
        activation: "not-requested" as const,
      };
    }),
});
