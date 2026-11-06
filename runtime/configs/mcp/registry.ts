/** Two small registry domains; selectors bind only after receiver selection. */
import { dirname } from "node:path";
import { realpath } from "node:fs/promises";
import { assertId, type Domain, type Scope } from "../../registry/model.ts";
import {
  validatePathSelector,
  resolvePathSelector,
  bindContextConfigs,
  getConfigContext,
  type PathSelector,
  type ConfigSpec,
} from "../../../files/config/context.ts";
import { CONTRACT, capabilities, object, text, type Capabilities } from "./contract.ts";
import { type Remote } from "../../../files/config-remote/operations.ts";

export type Receiver = {
  version: 1;
  id: string;
  audience: Scope;
  enabled?: boolean;
  accepts: Capabilities;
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
export type Offer = {
  version: 1;
  id: string;
  enabled?: boolean;
  contract: typeof CONTRACT;
  records: { id: string; source: PathSelector }[];
  receivers: string[] | null;
};
function metadata(raw: Record<string, unknown>): string {
  if (raw.version !== 1 || (raw.enabled !== undefined && typeof raw.enabled !== "boolean"))
    throw new Error("invalid MCP descriptor version/participation");
  const id = text(raw.id, "MCP identity");
  assertId(id);
  return id;
}
function ids(raw: unknown): string[] {
  if (!Array.isArray(raw)) throw new Error("MCP receivers must be null or a list");
  const result = raw.map((v) => {
    const id = text(v, "receiver ID");
    assertId(id);
    return id;
  });
  if (new Set(result).size !== result.length) throw new Error("duplicate MCP receiver ID");
  return result;
}
export const mcpProviders: Domain<Offer> = {
  collection: "configs/mcp/providers.d",
  identity: (v) => v.id,
  enabled: (v) => v.enabled !== false,
  scope: () => undefined,
  decode(value) {
    const raw = object(value, "MCP offer"),
      id = metadata(raw);
    if (raw.contract !== CONTRACT || !Array.isArray(raw.records) || !raw.records.length)
      throw new Error("MCP offer requires contract and records");
    const records = raw.records.map((value) => {
      const r = object(value, "MCP offer record"),
        id = text(r.id, "record ID");
      assertId(id);
      return { id, source: validatePathSelector(r.source, "MCP source") };
    });
    if (new Set(records.map((r) => r.id)).size !== records.length)
      throw new Error("duplicate MCP record ID");
    return {
      version: 1,
      id,
      enabled: raw.enabled as boolean | undefined,
      contract: CONTRACT,
      records,
      receivers: raw.receivers == null ? null : ids(raw.receivers),
    };
  },
};
export const mcpConsumers: Domain<Receiver> = {
  collection: "configs/mcp/consumers.d",
  identity: (v) => v.id,
  enabled: (v) => v.enabled !== false,
  scope: (v) => v.audience,
  decode(value) {
    const raw = object(value, "MCP receiver"),
      id = metadata(raw),
      c = object(raw.config, "CONFIG binding");
    if (!["user", "system"].includes(String(raw.audience)) || raw.registration !== "link")
      throw new Error("invalid MCP receiver audience/registration");
    return {
      version: 1,
      id,
      audience: raw.audience as Scope,
      enabled: raw.enabled as boolean | undefined,
      accepts: capabilities(raw.accepts),
      registration: "link",
      config: {
        spec: validatePathSelector(c.spec, "CONFIG spec"),
        runner: validatePathSelector(c.runner, "CONFIG runner"),
        definition: text(c.definition, "definition"),
        recipe: text(c.recipe, "recipe"),
        input: text(c.input, "input"),
        context: text(c.context, "context"),
      },
    };
  },
};
export async function selectorPath(selector: PathSelector, descriptor: string): Promise<string> {
  return resolvePathSelector(selector, dirname(await realpath(descriptor)), "MCP owner selector");
}
/** Validate operative claims against the captured exact independent spec, never CONFIG_DEFAULT. */
export function bindReceiver(
  receiver: Receiver,
  spec: ConfigSpec,
): { spec: ConfigSpec; remote: Remote; output: string; clientOutput: string } {
  const { definition, recipe, input, context } = receiver.config;
  if (spec.identity !== definition) throw new Error("receiver CONFIG definition identity mismatch");
  const consumer = getConfigContext(spec, context);
  if (consumer.canonical || consumer.scope !== receiver.audience)
    throw new Error("receiver requires a noncanonical context of its audience");
  const canonical = bindContextConfigs(spec, "canonical", [recipe]);
  const destination = bindContextConfigs(spec, context, [recipe]);
  const config = canonical.configs[recipe];
  if (JSON.stringify(config.inputs) !== JSON.stringify(destination.configs[recipe].inputs))
    throw new Error("receiver has split input inventories");
  const inputs = config.inputs.filter((i) => i.name === input);
  const remote = (spec.remotes as Record<string, Remote> | undefined)?.[input];
  if (
    inputs.length !== 1 ||
    !remote ||
    remote.config !== recipe ||
    inputs[0].directory !== remote.directory ||
    inputs[0].pattern !== remote.pattern ||
    inputs[0].disabled_suffix !== remote.disabled_suffix
  )
    throw new Error("receiver remote binding mismatch");
  const selected = inputs[0],
    place = object(selected.place, "MCP placement");
  if (
    config.processor !== "json-deep-merge" ||
    place.as !== "object" ||
    !place.at ||
    selected.fuzings
  )
    throw new Error("MCP receiver requires object placement/json-deep-merge without fuzings");
  const subst =
    selected.envsubst === undefined ? undefined : object(selected.envsubst, "MCP envsubst");
  if (
    subst?.file ||
    (receiver.accepts.references === "rewrite-env"
      ? subst?.reference !== "{env:%s}"
      : subst !== undefined)
  )
    throw new Error("MCP receiver reference capability disagrees with envsubst");
  if (config.inputs.some((i) => i.fuzings))
    throw new Error("MCP pilot does not admit fuzings inventory");
  return {
    spec: {
      ...canonical,
      contexts: {
        canonical: {
          scope: "system",
          canonical: true,
          root: { path: "/" },
          configs: {
            [recipe]: {
              output: { path: config.output },
              inputs: config.inputs.map((i) => ({ path: String(i.file ?? i.directory) })),
            },
          },
        },
      },
    },
    remote,
    output: config.output,
    clientOutput: destination.configs[recipe].output,
  };
}
