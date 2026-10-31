#!/usr/bin/env node
/** One-time, strict-JSON capture; never reads or writes implicit live paths. */
import { lstat, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

type ObjectValue = Record<string, unknown>;
export interface AdoptionOptions {
  server: string;
  cli: string;
  destination: string;
}
export interface AdoptionReceipt {
  destination: string;
  paths: string[];
  retiredKeys: string[];
  servers: string[];
  tombstones: string[];
}

function object(value: unknown, label: string): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  return value as ObjectValue;
}
function filename(name: string, label: string): string {
  if (
    !/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name) ||
    name === "." ||
    name === ".." ||
    name.endsWith(".disabled")
  )
    throw new Error(`${label} has an unsafe filename`);
  return name;
}
function array(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  return value;
}
function plugins(value: unknown): unknown[] {
  return array(value, "plugin").map((entry) => {
    if (typeof entry === "string") return entry;
    if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === "string") {
      object(entry[1], "plugin options");
      return { package: entry[0], options: entry[1] };
    }
    throw new Error("unsupported legacy plugin entry");
  });
}
function permissions(value: unknown): unknown[] {
  if (typeof value === "string") return [{ action: "*", resource: "*", effect: effect(value) }];
  const result: unknown[] = [];
  for (const [key, rule] of Object.entries(object(value, "permission"))) {
    if (key === "doom_loop") continue;
    const action =
      (
        {
          bash: "shell",
          task: "subagent",
          write: "edit",
          patch: "edit",
          apply_patch: "edit",
        } as Record<string, string>
      )[key] ?? key;
    if (typeof rule === "string") result.push({ action, resource: "*", effect: effect(rule) });
    else
      for (const [resource, val] of Object.entries(object(rule, "permission rule")))
        result.push({ action, resource, effect: effect(val) });
  }
  return result;
}
function effect(value: unknown): string {
  if (value !== "allow" && value !== "ask" && value !== "deny")
    throw new Error("unsupported permission effect");
  return value;
}
function mcpRecord(value: unknown): ObjectValue | undefined {
  const source = object(value, "MCP record");
  if (!Object.hasOwn(source, "type")) {
    if (
      Object.keys(source).every((k) => k === "enabled" || k === "disabled") &&
      Object.keys(source).length
    ) {
      for (const v of Object.values(source))
        if (typeof v !== "boolean") throw new Error("invalid MCP tombstone");
      return undefined;
    }
    throw new Error("MCP record requires a type");
  }
  const allowed =
    source.type === "local"
      ? [
          "type",
          "command",
          "cwd",
          "environment",
          "enabled",
          "disabled",
          "codemode",
          "timeout",
          "protocol",
        ]
      : source.type === "remote"
        ? [
            "type",
            "url",
            "headers",
            "oauth",
            "enabled",
            "disabled",
            "codemode",
            "timeout",
            "protocol",
          ]
        : [];
  if (!allowed.length || Object.keys(source).some((key) => !allowed.includes(key)))
    throw new Error("unsupported MCP record fields or type");
  for (const key of ["enabled", "disabled", "codemode"])
    if (source[key] !== undefined && typeof source[key] !== "boolean")
      throw new Error(`invalid MCP ${key}`);
  if (
    source.protocol !== undefined &&
    !["legacy", "auto", "2026-07-28"].includes(source.protocol as string)
  )
    throw new Error("invalid MCP protocol");
  if (
    source.type === "local" &&
    (!Array.isArray(source.command) ||
      !source.command.length ||
      source.command.some((x) => typeof x !== "string"))
  )
    throw new Error("invalid MCP command");
  if (source.type === "remote" && typeof source.url !== "string")
    throw new Error("invalid MCP url");
  for (const key of ["environment", "headers"])
    if (
      source[key] !== undefined &&
      Object.values(object(source[key], `MCP ${key}`)).some((x) => typeof x !== "string")
    )
      throw new Error(`invalid MCP ${key}`);
  if (source.cwd !== undefined && typeof source.cwd !== "string")
    throw new Error("invalid MCP cwd");
  const result = { ...source };
  delete result.enabled;
  delete result.disabled;
  if (typeof source.timeout === "number") {
    if (!Number.isSafeInteger(source.timeout) || source.timeout <= 0)
      throw new Error("invalid MCP timeout");
    result.timeout = {
      startup: source.timeout,
      catalog: source.timeout,
      execution: source.timeout,
    };
  } else if (source.timeout !== undefined) {
    const timeout = object(source.timeout, "MCP timeout");
    if (
      Object.entries(timeout).some(
        ([k, v]) =>
          !["startup", "catalog", "execution"].includes(k) ||
          typeof v !== "number" ||
          !Number.isSafeInteger(v) ||
          v <= 0,
      )
    )
      throw new Error("invalid MCP timeout");
  }
  if (source.oauth !== undefined && source.oauth !== false) {
    const oauth = object(source.oauth, "MCP oauth");
    const keys: Record<string, string> = {
      clientId: "client_id",
      clientSecret: "client_secret",
      callbackPort: "callback_port",
      redirectUri: "redirect_uri",
      client_id: "client_id",
      client_secret: "client_secret",
      callback_port: "callback_port",
      redirect_uri: "redirect_uri",
      auth_server_metadata_url: "auth_server_metadata_url",
      scope: "scope",
    };
    const converted: ObjectValue = {};
    for (const [key, val] of Object.entries(oauth)) {
      const next = keys[key];
      if (
        !next ||
        Object.hasOwn(converted, next) ||
        (next === "callback_port"
          ? typeof val !== "number" || !Number.isInteger(val) || val < 1 || val > 65535
          : typeof val !== "string")
      )
        throw new Error("unsupported or conflicting MCP oauth field");
      converted[next] = val;
    }
    result.oauth = converted;
  }
  return result;
}
function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Preflight both sources and conversions before creating the exclusive destination. */
export async function adoptConfig(options: AdoptionOptions): Promise<AdoptionReceipt> {
  const serverPath = resolve(options.server),
    cliPath = resolve(options.cli),
    destination = resolve(options.destination);
  try {
    await lstat(destination);
    throw new Error("destination already exists");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const [serverBytes, cliBytes] = await Promise.all([readFile(serverPath), readFile(cliPath)]);
  let server: ObjectValue, cli: ObjectValue;
  try {
    server = object(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(serverBytes)),
      "server",
    );
  } catch {
    throw new Error("server source is not a strict JSON object");
  }
  try {
    cli = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(cliBytes)), "cli");
  } catch {
    throw new Error("cli source is not a strict JSON object");
  }
  const retiredKeys: string[] = [],
    servers: string[] = [],
    tombstones: string[] = [];
  const outputs = new Map<string, string | Buffer>();
  const serverFacet = { ...server },
    cliFacet = { ...cli };
  for (const key of [
    "provider",
    "tools",
    "agent",
    "mode",
    "command",
    "enabled_providers",
    "disabled_providers",
    "small_model",
    "autoshare",
    "reference",
    "logLevel",
    "subagent_depth",
    "layout",
    "attachment",
    "snapshot",
  ])
    if (Object.hasOwn(server, key))
      throw new Error(`unsupported legacy ${key}; migrate explicitly`);
  if (server.skills !== undefined && !Array.isArray(server.skills))
    throw new Error("unsupported legacy skills; migrate explicitly");
  for (const [parent, keys] of [
    ["compaction", ["tail_turns", "prune"]],
    ["experimental", ["batch_tool", "openTelemetry", "primary_tools", "continue_loop_on_deny"]],
  ] as const) {
    if (
      server[parent] !== undefined &&
      keys.some((key) => Object.hasOwn(object(server[parent], parent), key))
    )
      throw new Error(`unsupported legacy ${parent} field; migrate explicitly`);
  }
  for (const key of ["autoupdate", "permission", "plugin", "server", "keybinds"])
    if (Object.hasOwn(server, key)) {
      retiredKeys.push(key);
      delete serverFacet[key];
    }
  if (server.autoupdate !== undefined && server.update === undefined) {
    const updates = new Map<unknown, string>([
      [true, "auto"],
      [false, "disable"],
      ["notify", "notify"],
    ]);
    if (!updates.has(server.autoupdate)) throw new Error("unsupported autoupdate");
    serverFacet.update = updates.get(server.autoupdate);
  }
  if (
    server.permission !== undefined &&
    typeof server.permission === "object" &&
    server.permission !== null &&
    Object.hasOwn(server.permission, "doom_loop")
  )
    retiredKeys.push("permission.doom_loop");
  if (server.permissions !== undefined || server.permission !== undefined)
    outputs.set(
      "server/permissions/90-personal.json",
      json([
        ...(server.permission === undefined ? [] : permissions(server.permission)),
        ...(server.permissions === undefined ? [] : array(server.permissions, "permissions")),
      ]),
    );
  delete serverFacet.permissions;
  if (server.plugins !== undefined || server.plugin !== undefined)
    outputs.set(
      "server/plugins/90-personal.json",
      json([
        ...(server.plugin !== undefined ? plugins(server.plugin) : []),
        ...(server.plugins !== undefined ? array(server.plugins, "plugins") : []),
      ]),
    );
  delete serverFacet.plugins;
  if (server.providers !== undefined) {
    for (const [name, value] of Object.entries(object(server.providers, "providers"))) {
      filename(name, "provider name");
      object(value, "provider");
      outputs.set(`server/providers/${name}.json`, json(value));
    }
    delete serverFacet.providers;
  }
  if (server.mcp !== undefined) {
    const mcp = object(server.mcp, "mcp"),
      native = mcp.servers === undefined ? {} : object(mcp.servers, "mcp.servers");
    const settings: ObjectValue = {},
      records: ObjectValue = {};
    for (const [key, value] of Object.entries(mcp)) {
      if (key === "servers") continue;
      if (["timeout"].includes(key)) settings[key] = value;
      else records[key] = value;
    }
    Object.assign(records, native);
    for (const [name, value] of Object.entries(records)) {
      filename(name, "MCP name");
      const record = mcpRecord(value);
      if (record) {
        servers.push(name);
        outputs.set(`server/mcp/${name}.json.disabled`, json(record));
      } else tombstones.push(name);
    }
    if (Object.keys(settings).length) serverFacet.mcp = settings;
    else delete serverFacet.mcp;
  }
  if (cli.plugins !== undefined) {
    outputs.set("cli/plugins/90-personal.json", json(array(cli.plugins, "cli.plugins")));
    delete cliFacet.plugins;
  }
  if (Object.hasOwn(cli, "plugin"))
    throw new Error("unsupported legacy cli.plugin; migrate explicitly");
  outputs.set("server/facets/90-personal.json", json(serverFacet));
  outputs.set("cli/facets/90-personal.json", json(cliFacet));
  outputs.set("archive/opencode.json", serverBytes);
  outputs.set("archive/cli.json", cliBytes);
  outputs.set(
    "manifest.json",
    json({ sources: { server: serverPath, cli: cliPath }, retiredKeys, servers, tombstones }),
  );
  const dirs = [
    "archive",
    "server/facets",
    "server/providers",
    "server/permissions",
    "server/plugins",
    "server/mcp",
    "cli/facets",
    "cli/plugins",
  ];
  await mkdir(destination, { mode: 0o700 });
  try {
    for (const dir of dirs) await mkdir(join(destination, dir), { recursive: true, mode: 0o700 });
    for (const [path, content] of outputs)
      await writeFile(join(destination, path), content, { mode: 0o600, flag: "wx" });
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
  return {
    destination,
    paths: [...outputs.keys()].map((path) => join(destination, path)),
    retiredKeys,
    servers,
    tombstones,
  };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      server: { type: "string" },
      cli: { type: "string" },
      destination: { type: "string" },
    },
    strict: true,
  });
  if (!values.server || !values.cli || !values.destination)
    throw new Error("--server, --cli and --destination are required");
  const receipt = await adoptConfig({
    server: values.server,
    cli: values.cli,
    destination: values.destination,
  });
  for (const path of receipt.paths) console.log(path);
}
if (process.argv[1])
  Promise.all([realpath(process.argv[1]), realpath(fileURLToPath(import.meta.url))])
    .then(([path, modulePath]) => {
      if (path === modulePath) return main();
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : "adoption failed");
      process.exitCode = 1;
    });
