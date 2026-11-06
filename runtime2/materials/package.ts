import { Effect, Schema } from "effect";
import { mkdir, copyFile, chmod, writeFile, rename, symlink, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { admitted, Invocation, program, occurrenceKey } from "../core/program.ts";
import { decode, fault, io } from "../core/fault.ts";
import { within } from "../core/binding.ts";
import { Artifact, inspectArtifact, verifyArtifact } from "./artifact.ts";
import { Snapshot, snapshot, verifySnapshot } from "../files/snapshot.ts";
import { deliver } from "../files/delivery.ts";

export const PackageEntry = Schema.Struct({ artifact: Artifact, destination: Schema.String });
export const PackageManifest = Schema.Struct({
  version: Schema.Literal(1),
  id: Schema.String,
  entries: Schema.Array(
    Schema.Struct({
      destination: Schema.String,
      digest: Schema.String,
      mode: Schema.Number,
      size: Schema.Number,
    }),
  ),
});
const PackRequest = Schema.Struct({
  entries: Schema.Array(PackageEntry),
  directory: Schema.String,
});
export const pack = program({
  id: "material/package/create",
  description: "Create a retained offline material generation, never host-activate it",
  request: PackRequest,
  admission: PackRequest,
  result: Schema.Struct({
    manifest: Artifact,
    directory: Schema.String,
    generation: Schema.String,
  }),
  admit: (request, context) =>
    Effect.gen(function* () {
      const seen = new Set<string>();
      for (const entry of request.entries) {
        within("/logical-tree", entry.destination);
        if (path.isAbsolute(entry.destination) || seen.has(entry.destination))
          return yield* fault("package", "invalid-destination", entry.destination);
        seen.add(entry.destination);
      }
      return admitted(
        { ...request, directory: within(context.binding.target.root, request.directory) },
        { claims: ["material-only", "retained-generation", "no-activation"] },
      );
    }),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      const generation = randomUUID();
      const root = path.join(input.directory, "generations", generation);
      const staging = `${root}.staging`;
      const entries: (typeof PackageManifest.Type.entries)[number][] = [];
      for (const entry of input.entries) {
        yield* verifyArtifact(entry.artifact);
        const destination = within(path.join(staging, "tree"), entry.destination);
        yield* io("package", "copy", async () => {
          await mkdir(path.dirname(destination), { recursive: true });
          await copyFile(entry.artifact.path, destination);
          await chmod(destination, entry.artifact.mode);
        });
        const copied = yield* inspectArtifact(
          destination,
          occurrenceKey(current),
          entry.artifact.name,
        );
        if (copied.digest !== entry.artifact.digest)
          return yield* fault("package", "source-changed", entry.artifact.path);
        entries.push({
          destination: entry.destination,
          digest: copied.digest,
          size: copied.size,
          mode: copied.mode,
        });
      }
      yield* io("package", "manifest", async () => {
        await mkdir(staging, { recursive: true });
        await writeFile(
          path.join(staging, "manifest.json"),
          `${JSON.stringify({ version: 1, id: generation, entries }, null, 2)}\n`,
        );
        await rename(staging, root);
        const pointer = path.join(input.directory, `.current-${generation}`);
        await symlink(path.relative(input.directory, root), pointer);
        await rename(pointer, path.join(input.directory, "current"));
      });
      return {
        manifest: yield* inspectArtifact(
          path.join(root, "manifest.json"),
          occurrenceKey(current),
          "package-manifest",
          "application/json",
        ),
        directory: root,
        generation,
      };
    }),
});

const UnpackRequest = Schema.Struct({ manifest: Artifact });
const UnpackAdmission = Schema.Struct({
  manifest: Artifact,
  entries: Schema.Array(Schema.Struct({ source: Artifact, destination: Snapshot })),
});
export const unpack = program({
  id: "material/package/install-offline",
  description: "Verify a package and install into an explicit offline tree, not a running manager",
  request: UnpackRequest,
  admission: UnpackAdmission,
  result: Schema.Struct({
    installed: Schema.Array(Artifact),
    activation: Schema.Literal("not-requested"),
  }),
  admit: (request, context) =>
    Effect.gen(function* () {
      yield* verifyArtifact(request.manifest);
      const raw = yield* io(
        "package",
        "read",
        async () => JSON.parse(await readFile(request.manifest.path, "utf8")) as unknown,
      );
      const manifest = yield* decode(PackageManifest, raw);
      const entries = [];
      const seen = new Set<string>();
      for (const entry of manifest.entries) {
        if (path.isAbsolute(entry.destination) || seen.has(entry.destination))
          return yield* fault("package", "invalid-entry", entry.destination);
        seen.add(entry.destination);
        const source = yield* inspectArtifact(
          within(path.join(path.dirname(request.manifest.path), "tree"), entry.destination),
          request.manifest.producer,
          entry.destination,
        );
        if (
          source.digest !== entry.digest ||
          source.mode !== entry.mode ||
          source.size !== entry.size
        )
          return yield* fault("package", "corrupt-entry", entry.destination);
        entries.push({
          source,
          destination: yield* snapshot(within(context.binding.target.root, entry.destination)),
        });
      }
      return admitted(
        { manifest: request.manifest, entries },
        {
          claims: ["offline-tree-publication", "no-manager-or-boot-activation"],
          verify: verifyArtifact(request.manifest).pipe(
            Effect.andThen(
              Effect.forEach(entries, (entry) =>
                verifySnapshot(entry.destination).pipe(
                  Effect.andThen(verifyArtifact(entry.source)),
                ),
              ),
            ),
            Effect.asVoid,
          ),
        },
      );
    }),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      yield* verifyArtifact(input.manifest);
      const installed: Artifact[] = [];
      for (const entry of input.entries)
        installed.push(
          yield* deliver({
            ...entry,
            representation: "copy",
            producer: occurrenceKey(current),
          }).pipe(
            Effect.mapError((error) =>
              installed.length
                ? fault(
                    "package",
                    "partial-install",
                    error.message,
                    "partial",
                    "Earlier offline files remain; inspect installed entry receipts before repair.",
                  )
                : error,
            ),
          ),
        );
      return { installed, activation: "not-requested" as const };
    }),
});
