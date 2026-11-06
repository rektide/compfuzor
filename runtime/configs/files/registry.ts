/** Passive file ownership/binding descriptions, not native compatibility or delivery. */
import { assertId, type Domain, type Scope } from "../../registry/model.ts";
import { validatePathSelector, type PathSelector } from "../../../files/config/context.ts";

export type FileOffer = {
  version: 1;
  id: string;
  audience: Scope;
  enabled?: boolean;
  contract: string;
  files: { name: string; source: PathSelector }[];
};
export type FileReceiver = {
  version: 1;
  id: string;
  audience: Scope;
  enabled?: boolean;
  accepts: { contract: string };
  config: {
    spec: PathSelector;
    definition: string;
    recipe: string;
    input: string;
    context: string;
    runner: PathSelector;
  };
  registration: "link";
};

function object(value: unknown, keys: string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((key) => !keys.includes(key)))
    throw new Error(`${label} has unknown settings`);
  return raw;
}
function identity(value: unknown): string {
  if (typeof value !== "string" || /[\0\r\n\t]/.test(value))
    throw new Error("file descriptor identity must be a single-line string");
  assertId(value);
  return value;
}
function contract(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.trim() !== value ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*\/v[1-9][0-9]*$/.test(value)
  )
    throw new Error("file contract requires a namespaced versioned identity");
  return value;
}
function metadata(raw: Record<string, unknown>) {
  if (
    raw.version !== 1 ||
    (raw.audience !== "user" && raw.audience !== "system") ||
    (raw.enabled !== undefined && typeof raw.enabled !== "boolean")
  )
    throw new Error("invalid file descriptor version/audience/participation");
  return {
    version: 1 as const,
    id: identity(raw.id),
    audience: raw.audience as Scope,
    enabled: raw.enabled as boolean | undefined,
  };
}

export const fileProviders: Domain<FileOffer> = {
  collection: "configs/files/providers.d",
  identity: (value) => value.id,
  enabled: (value) => value.enabled !== false,
  scope: (value) => value.audience,
  decode(value) {
    const raw = object(
      value,
      ["version", "id", "audience", "enabled", "contract", "files"],
      "file offer",
    );
    if (!Array.isArray(raw.files) || !raw.files.length)
      throw new Error("file offer requires exact files");
    const files = raw.files.map((value) => {
      const file = object(value, ["name", "source"], "offered file");
      return {
        name: identity(file.name),
        source: validatePathSelector(file.source, "offered file source"),
      };
    });
    if (new Set(files.map((file) => file.name)).size !== files.length)
      throw new Error("duplicate offered filename");
    return { ...metadata(raw), contract: contract(raw.contract), files };
  },
};

export const fileConsumers: Domain<FileReceiver> = {
  collection: "configs/files/consumers.d",
  identity: (value) => value.id,
  enabled: (value) => value.enabled !== false,
  scope: (value) => value.audience,
  decode(value) {
    const raw = object(
      value,
      ["version", "id", "audience", "enabled", "accepts", "config", "registration"],
      "file receiver",
    );
    const accepts = object(raw.accepts, ["contract"], "file accepts");
    const config = object(
      raw.config,
      ["spec", "definition", "recipe", "input", "context", "runner"],
      "CONFIG binding",
    );
    if (raw.registration !== "link") throw new Error("file receiver requires link registration");
    const context = identity(config.context);
    if (context === "canonical") throw new Error("file receiver requires a noncanonical context");
    return {
      ...metadata(raw),
      accepts: { contract: contract(accepts.contract) },
      registration: "link",
      config: {
        spec: validatePathSelector(config.spec, "CONFIG spec"),
        runner: validatePathSelector(config.runner, "CONFIG runner"),
        definition: identity(config.definition),
        recipe: identity(config.recipe),
        input: identity(config.input),
        context,
      },
    };
  },
};
