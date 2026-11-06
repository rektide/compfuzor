import { Effect, Schema } from "effect";
import { mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { Binding, within } from "../core/binding.ts";
import { admitted, Invocation, offers, program, protocol, occurrenceKey } from "../core/program.ts";
import { fault, io } from "../core/fault.ts";
import { Artifact, inspectArtifact, verifyArtifact, Materials } from "../materials/artifact.ts";
import { checkedProcess } from "../execution/process.ts";
import { Snapshot, snapshot } from "../files/snapshot.ts";
import { deliver } from "../files/delivery.ts";

export const BuildProducts = protocol<{
  readonly format: "native-binary";
  readonly installation: "explicit";
}>("compfuzor/build/products/v1");
const BuildRequest = Schema.Struct({
  source: Artifact,
  header: Schema.NullOr(Artifact),
  name: Schema.String,
  flags: Schema.Array(Schema.String),
});
const BuildAdmission = Schema.Struct({
  ...BuildRequest.fields,
  directory: Schema.String,
  binding: Binding,
});
export const BuildResult = Schema.Struct({
  products: Schema.Array(Artifact),
  compiler: Schema.String,
  target: Schema.String,
  stdout: Schema.String,
});

export const compile = program({
  id: "build/c/compile",
  description:
    "Compile explicit source and CONFIG-produced header into a retained product; do not install",
  request: BuildRequest,
  admission: BuildAdmission,
  result: BuildResult,
  protocols: offers([
    [BuildProducts, { format: "native-binary", installation: "explicit" }],
    [Materials, { description: "Native executable product" }],
  ]),
  admit: (request, context) =>
    Effect.gen(function* () {
      if (!/^[a-zA-Z0-9_-]+$/.test(request.name))
        return yield* fault("c", "invalid-product-name", request.name);
      if (!context.binding.execution.tools.cc)
        return yield* fault("c", "missing-compiler", "Bind execution.tools.cc explicitly");
      if (context.binding.execution.kind !== "local")
        return yield* fault(
          "c",
          "unsupported-target",
          "Native compiler requires local execution; cross-compilation is not implemented",
        );
      return admitted(
        {
          ...request,
          binding: context.binding,
          directory: within(context.binding.target.root, ".runtime2/builds"),
        },
        {
          claims: ["trusted-compiler-execution", "retained-build-product"],
          conditions: [
            {
              id: "source",
              state: "deferred",
              description: "Verify exact producer artifacts at build consumption",
            },
          ],
        },
      );
    }),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      yield* verifyArtifact(input.source);
      if (input.header) yield* verifyArtifact(input.header);
      yield* io("c", "build-parent", () => mkdir(input.directory, { recursive: true }));
      const root = yield* io("c", "build-root", () =>
        mkdtemp(path.join(input.directory, "build-")),
      );
      const output = path.join(root, input.name);
      const result = yield* checkedProcess(input.binding, {
        tool: "cc",
        cwd: root,
        args: [
          ...input.flags,
          ...(input.header ? ["-include", input.header.path] : []),
          input.source.path,
          "-o",
          output,
        ],
      });
      yield* verifyArtifact(input.source);
      if (input.header) yield* verifyArtifact(input.header);
      const product = yield* inspectArtifact(
        output,
        occurrenceKey(current),
        input.name,
        "application/x-executable",
      );
      yield* current.evidence("build-product", {
        name: product.name,
        digest: product.digest,
        path: product.path,
      });
      return {
        products: [product],
        compiler: input.binding.execution.tools.cc,
        target: `${process.platform}/${process.arch}`,
        stdout: result.stdout,
      };
    }),
});

const InstallRequest = Schema.Struct({
  products: Schema.Array(Artifact),
  directory: Schema.String,
  representation: Schema.Literals(["copy", "link"]),
});
const InstallAdmission = Schema.Struct({
  ...InstallRequest.fields,
  destinations: Schema.Array(Snapshot),
});
export const install = program({
  id: "build/products/install",
  description:
    "Explicitly expose selected products as copy/link entries; earlier entries remain on later failure",
  request: InstallRequest,
  admission: InstallAdmission,
  result: Schema.Struct({ installed: Schema.Array(Artifact), representation: Schema.String }),
  admit: (request, context) =>
    Effect.gen(function* () {
      const destinations = [];
      const seen = new Set<string>();
      for (const product of request.products) {
        if (seen.has(product.name) || path.basename(product.name) !== product.name)
          return yield* fault("install", "duplicate-or-invalid-product", product.name);
        seen.add(product.name);
        destinations.push(
          yield* snapshot(
            within(context.binding.target.root, path.join(request.directory, product.name)),
          ),
        );
      }
      return admitted(
        { ...request, destinations },
        { claims: ["explicit-product-exposure", "per-entry-atomic/no-batch-rollback"] },
      );
    }),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      const installed: Artifact[] = [];
      for (const [index, product] of input.products.entries()) {
        const published = yield* deliver({
          source: product,
          destination: input.destinations[index],
          representation: input.representation,
          producer: occurrenceKey(current),
        }).pipe(
          Effect.mapError((error) =>
            installed.length
              ? fault(
                  "install",
                  "partial-install",
                  error.message,
                  "partial",
                  `Earlier products remain: ${installed.map((item) => item.path).join(", ")}`,
                )
              : error,
          ),
        );
        installed.push(published);
        yield* current.evidence("product-installed", {
          name: product.name,
          path: published.path,
          digest: published.digest,
        });
      }
      return { installed, representation: input.representation };
    }),
});
