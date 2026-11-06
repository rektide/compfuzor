import { describe, it, expect, afterEach } from "vitest";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  copyFile,
  chmod,
  symlink,
  readlink,
  rename,
  rm,
  link,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  CONTRACT,
  portableRecord,
  incompatibility,
  type Capabilities,
} from "../../runtime/configs/mcp/contract.ts";
import {
  admitMcpOffer,
  runMcpOffer,
  type McpRequest,
} from "../../runtime/configs/mcp/invocation.ts";
import { explicitPolicy } from "../../runtime/registry/policy.ts";
import { register } from "../../runtime/registry/register.ts";
import { mcpConsumers } from "../../runtime/configs/mcp/registry.ts";
import { administer } from "../../runtime/registry/admin.ts";
import { bindRegistryPolicies } from "../../runtime/registry/pair.ts";
import type { ConfigSpec } from "../../files/config/context.ts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
const accepts: Capabilities = {
  contract: CONTRACT,
  transports: ["local", "remote"],
  optionalFields: ["environment", "headers"],
  references: "native-dollar-env",
};
const validator = [process.execPath, resolve("files/runtime/compfuzor-runtime.ts"), "mcp"];
async function json(path: string, value: unknown) {
  await mkdir(resolve(path, ".."), { recursive: true });
  await writeFile(path, JSON.stringify(value));
}
async function fixture() {
  const root = await mkdtemp("/tmp/opencode/mcp-registry-");
  roots.push(root);
  const providers = join(root, "providers"),
    consumers = join(root, "consumers"),
    masks = join(root, "masks");
  const registries = {
    providers: explicitPolicy("user", [providers], providers),
    consumers: explicitPolicy("user", [consumers, masks], consumers),
  };
  const source = join(root, "owner/mcp.json"),
    offer = join(root, "owner/provider.json");
  await json(source, {
    type: "remote",
    url: "https://example.test/mcp",
    headers: { Authorization: "Bearer ${TOKEN}" },
  });
  await json(offer, {
    version: 1,
    id: "producer",
    contract: CONTRACT,
    records: [{ id: "server", source: { relative: "mcp.json" } }],
  });
  const request: McpRequest = { offer, audience: "user", registries };
  async function receiver(
    id: string,
    options: {
      references?: Capabilities["references"];
      hook?: string;
      initial?: string;
      validate?: string;
      enabled?: boolean;
    } = {},
  ) {
    const dir = join(root, id),
      input = join(dir, "etc/inputs"),
      output = join(dir, "etc/output.json"),
      client = join(root, "clients", id + ".json");
    const runner = join(dir, "bin/config/run.sh"),
      leaf = join(dir, "bin/internal/config/main");
    await mkdir(input, { recursive: true });
    await mkdir(resolve(leaf, ".."), { recursive: true });
    await mkdir(resolve(runner, ".."), { recursive: true });
    await copyFile("files/config-run.sh", runner);
    await chmod(runner, 0o700);
    await copyFile("files/config-processor.sh", join(dir, "bin/config/processor.sh"));
    await writeFile(
      leaf,
      '#!/bin/bash\nexec bash "$DIR/bin/config/processor.sh" json-deep-merge "$@"\n',
      { mode: 0o700 },
    );
    const references = options.references ?? "native-dollar-env";
    const inputs = [
      {
        glob: input + "/*.json",
        directory: input,
        pattern: "*.json",
        name: "portable",
        disabled_suffix: ".disabled",
        place: { at: "servers", as: "object" },
        ...(references === "rewrite-env" ? { envsubst: { reference: "{env:%s}" } } : {}),
      },
    ];
    const bindings = { main: { output: { path: output }, inputs: [{ path: input }] } };
    const spec: ConfigSpec = {
      version: 2,
      identity: "independent",
      defaultContext: "user",
      transaction_validate: options.hook,
      configs: {
        main: { output, inputs, processor: "json-deep-merge", leaf, validate: options.validate },
      },
      remotes: {
        portable: {
          config: "main",
          directory: input,
          pattern: "*.json",
          disabled_suffix: ".disabled",
          initial: options.initial,
        },
      },
      contexts: {
        canonical: { scope: "system", canonical: true, root: { path: "/" }, configs: bindings },
        user: {
          scope: "user",
          root: { path: "/" },
          configs: { main: { output: { path: client }, inputs: [{ path: input }] } },
        },
      },
    };
    const specPath = join(dir, "etc/spec.json"),
      descriptor = join(dir, "etc/receiver.json");
    await json(specPath, spec);
    await json(descriptor, {
      version: 1,
      id,
      enabled: options.enabled,
      audience: "user",
      registration: "link",
      accepts: { ...accepts, references },
      config: {
        spec: { relative: "spec.json" },
        definition: "independent",
        recipe: "main",
        input: "portable",
        context: "user",
        runner: { path: runner },
      },
    });
    await register({ domain: mcpConsumers, policy: registries.consumers, source: descriptor });
    return { dir, input, output, client, spec, specPath, descriptor };
  }
  return { root, request, source, offer, registries, receiver, consumers, masks };
}
describe("portable MCP contract", () => {
  it("rejects activation, wrong types/transports and malformed references", () => {
    for (const raw of [
      { type: "local", command: [] },
      { type: "remote", url: "x", disabled: true },
      { type: "remote", url: "x", command: ["x"] },
      { type: "remote", url: "${TOKEN:-fallback}" },
      { type: "remote", url: "x", headers: { X: 3 } },
    ])
      expect(() => portableRecord(raw)).toThrow();
    const raw = portableRecord({ type: "remote", url: "https://x", headers: { X: "${TOKEN}" } });
    expect(incompatibility(raw, { ...accepts, references: "none" })).toMatch(/references/);
    expect(incompatibility(raw, accepts)).toBeUndefined();
  });
});
describe("fixed MCP batch through real CONFIG worker", () => {
  it("selects exact records without pruning prior registrations", async () => {
    const f = await fixture(),
      a = await f.receiver("a");
    const second = join(f.root, "owner/second.json");
    await json(second, { type: "remote", url: "https://second" });
    const offer = JSON.parse(await readFile(f.offer, "utf8"));
    offer.records.push({ id: "second", source: { path: second } });
    await json(f.offer, offer);
    const batch = await admitMcpOffer({ ...f.request, records: ["server"] });
    expect(batch.members[0].registrations).toHaveLength(1);
    expect((await runMcpOffer(batch, validator)).code).toBe(0);
    const narrowed = await admitMcpOffer({ ...f.request, records: ["second"] });
    expect((await runMcpOffer(narrowed, validator)).code).toBe(0);
    expect(Object.keys(JSON.parse(await readFile(a.output, "utf8")).servers)).toEqual([
      "second",
      "server",
    ]);
  });
  it("provider metadata and filename disables require invocation force, while masks cannot be forced", async () => {
    const f = await fixture();
    await f.receiver("a");
    const offer = JSON.parse(await readFile(f.offer, "utf8"));
    offer.enabled = false;
    await json(f.offer, offer);
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/disabled/);
    expect(
      (await runMcpOffer(await admitMcpOffer({ ...f.request, forceEnable: true }), validator)).code,
    ).toBe(0);
    expect(await readlink(join(f.root, "providers/producer.json.disabled"))).toBe(f.offer);
    expect(JSON.parse(await readFile(f.offer, "utf8")).enabled).toBe(false);
    await rm(join(f.root, "providers/producer.json.disabled"));
    await symlink("/dev/null", join(f.root, "providers/producer.json"));
    await expect(admitMcpOffer({ ...f.request, forceEnable: true })).rejects.toThrow(
      /blocked|masked/,
    );
  });
  it("rejects effective provider workload redirection and foreign owner slots", async () => {
    const f = await fixture();
    await f.receiver("a");
    const higher = join(f.root, "provider-controls");
    await mkdir(higher);
    const offer = JSON.parse(await readFile(f.offer, "utf8"));
    offer.records[0].source = { path: join(f.root, "elsewhere.json") };
    await json(join(higher, "producer.json"), offer);
    const registries = {
      ...f.registries,
      providers: explicitPolicy(
        "user",
        [join(f.root, "providers"), higher],
        join(f.root, "providers"),
      ),
    };
    await expect(admitMcpOffer({ ...f.request, registries })).rejects.toThrow(/redirects/);
    await mkdir(join(f.root, "providers"));
    await symlink(join(higher, "producer.json"), join(f.root, "providers/producer.json"));
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/publication blocked/);
  });
  it("refuses incomplete paired policy documents and binds relative roots at the physical owner", async () => {
    const f = await fixture(),
      path = join(f.root, "policy.json");
    for (const value of [
      { version: 1, audiences: {} },
      { version: 1, audiences: { system: { providers: { roots: [], writeRoot: {} } } } },
    ]) {
      await json(path, value);
      await expect(bindRegistryPolicies("system", path)).rejects.toThrow(/pair|requires|root/);
    }
    await json(path, {
      version: 1,
      audiences: {
        system: {
          providers: { roots: [{ relative: "p" }], writeRoot: { relative: "p" } },
          consumers: { roots: [{ relative: "c" }], writeRoot: { relative: "c" } },
        },
      },
    });
    const indirect = join(f.root, "rendezvous/policy.json");
    await mkdir(dirname(indirect), { recursive: true });
    await symlink(path, indirect);
    const bound = await bindRegistryPolicies("system", indirect);
    expect(bound.providers.writeRoot).toBe(join(f.root, "p"));
    expect(bound.consumers.writeRoot).toBe(join(f.root, "c"));
  });
  it("fails all admission before provider publication for a later receiver's invalid exact binding", async () => {
    const f = await fixture();
    await f.receiver("a");
    const b = await f.receiver("b");
    const descriptor = JSON.parse(await readFile(b.descriptor, "utf8"));
    descriptor.config.definition = "wrong";
    await json(b.descriptor, descriptor);
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/identity mismatch/);
    await expect(readFile(join(f.root, "providers/producer.json"))).rejects.toThrow();
  });
  it("rejects physical cross-receiver membership aliases before any effects", async () => {
    const f = await fixture(),
      a = await f.receiver("a"),
      b = await f.receiver("b");
    await rm(b.input, { recursive: true });
    await symlink(a.input, b.input);
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/alias/);
  });
  it("checks unrelated inventory and registration topology again before provider publication", async () => {
    const f = await fixture(),
      a = await f.receiver("a");
    const batch = await admitMcpOffer(f.request);
    await json(join(a.input, "late.json"), {});
    await expect(runMcpOffer(batch, validator)).rejects.toThrow(/inventory changed/);
    await expect(readFile(join(f.root, "providers/producer.json"))).rejects.toThrow();
  });
  it("dry admission writes nothing; one native transaction updates canonical and leaves absent/copied clients alone", async () => {
    const f = await fixture(),
      a = await f.receiver("a", { references: "rewrite-env" }),
      b = await f.receiver("b");
    await json(b.client, { old: true });
    const batch = await admitMcpOffer(f.request);
    expect(batch.members.map((m) => m.id)).toEqual(["a", "b"]);
    await expect(readFile(a.output)).rejects.toThrow();
    await expect(readFile(join(f.root, "providers/producer.json"))).rejects.toThrow();
    const result = await runMcpOffer(batch, validator);
    expect(result.code, JSON.stringify(result)).toBe(0);
    expect(await readlink(join(a.input, "server.json"))).toBe(f.source);
    expect(await readFile(a.output, "utf8")).toContain("{env:TOKEN}");
    expect(await readFile(b.output, "utf8")).toContain("${TOKEN}");
    await expect(readFile(a.client)).rejects.toThrow();
    expect(JSON.parse(await readFile(b.client, "utf8"))).toEqual({ old: true });
  });
  it("force includes disabled default and subset without changing saved metadata, masks or nested disabled slots", async () => {
    const f = await fixture(),
      a = await f.receiver("a", { enabled: false, initial: "disabled" });
    expect((await admitMcpOffer(f.request)).members).toHaveLength(0);
    for (const targets of [undefined, ["a"]]) {
      const batch = await admitMcpOffer({ ...f.request, targets, forceEnable: true });
      expect(batch.members[0].forced).toBe(true);
      expect((await runMcpOffer(batch, validator)).code).toBe(0);
      expect(await readlink(join(a.input, "server.json.disabled"))).toBe(f.source);
      expect(JSON.parse(await readFile(a.output, "utf8"))).toEqual({});
    }
    expect(JSON.parse(await readFile(a.descriptor, "utf8")).enabled).toBe(false);
    await administer({
      domain: mcpConsumers,
      policy: f.registries.consumers,
      action: "mask",
      id: "a",
      targetRoot: f.masks,
    });
    await expect(
      admitMcpOffer({ ...f.request, targets: ["a"], forceEnable: true }),
    ).rejects.toThrow(/masked/);
    expect((await admitMcpOffer({ ...f.request, forceEnable: true })).members).toHaveLength(0);
  });
  it("rejects explicit incompatibility, unknown/duplicate/outside-subset selectors before provider writes", async () => {
    const f = await fixture();
    await f.receiver("amp", { references: "none" });
    expect((await admitMcpOffer(f.request)).skipped[0].reason).toMatch(/references/);
    for (const extra of [
      { targets: ["amp"] },
      { targets: ["missing"] },
      { targets: ["amp", "amp"] },
      { records: ["missing"] },
      { records: ["server", "server"] },
    ])
      await expect(admitMcpOffer({ ...f.request, ...extra })).rejects.toThrow();
    const offer = JSON.parse(await readFile(f.offer, "utf8"));
    offer.receivers = [];
    await json(f.offer, offer);
    await expect(admitMcpOffer({ ...f.request, targets: ["amp"] })).rejects.toThrow(/subset/);
  });
  it("restores a failed two-record receiver and still commits later admitted receiver once", async () => {
    const f = await fixture(),
      count = join(f.root, "count"),
      a = await f.receiver("a", { validate: "false" }),
      b = await f.receiver("b", { hook: `printf x >> '${count}'` });
    const second = join(f.root, "owner/second.json");
    await json(second, {
      type: "local",
      command: ["node", "cli.js"],
      environment: { DISPLAY: ":0" },
    });
    const offer = JSON.parse(await readFile(f.offer, "utf8"));
    offer.records.push({ id: "second", source: { path: second } });
    await json(f.offer, offer);
    await json(a.output, { old: true });
    const result = await runMcpOffer(await admitMcpOffer(f.request), validator);
    expect(result.code).toBe(1);
    expect(result.results.map((r) => r.status)).toEqual(["failed", "updated"]);
    expect(JSON.parse(await readFile(a.output, "utf8"))).toEqual({ old: true });
    await expect(readlink(join(a.input, "server.json"))).rejects.toThrow();
    await expect(readlink(join(a.input, "second.json"))).rejects.toThrow();
    expect(Object.keys(JSON.parse(await readFile(b.output, "utf8")).servers)).toEqual([
      "second",
      "server",
    ]);
    expect(await readFile(count, "utf8")).toBe("x");
  });
  it("guards original native hook, registry and unrelated input additions before publication", async () => {
    for (const mutation of ["input", "registry", "source"]) {
      const f = await fixture();
      const command =
        mutation === "input"
          ? `printf '{}' > '${f.root}/a/etc/inputs/late.json'`
          : mutation === "source"
            ? `printf '{}' > '${f.source}'`
            : `mv '${f.consumers}/a.json' '${f.consumers}/a.json.disabled'`;
      const a = await f.receiver("a", { hook: command });
      await json(a.output, { before: true });
      const result = await runMcpOffer(await admitMcpOffer(f.request), validator);
      expect(result.code, mutation).toBe(1);
      expect(JSON.parse(await readFile(a.output, "utf8"))).toEqual({ before: true });
    }
  });
  it("does not rediscover late receivers and rejects changed sources/specs/preexisting input topology", async () => {
    const f = await fixture(),
      a = await f.receiver("a");
    const batch = await admitMcpOffer(f.request);
    await f.receiver("late");
    expect((await runMcpOffer(batch, validator)).results.map((r) => r.id)).toEqual(["a"]);
    for (const path of [f.source, a.specPath]) {
      const batch = await admitMcpOffer(f.request);
      await writeFile(path, (await readFile(path, "utf8")) + " ");
      await expect(runMcpOffer(batch, validator)).rejects.toThrow(/changed/);
    }
  });
  it("conservative collision rejects foreign links and regular adopted files without effects", async () => {
    const f = await fixture(),
      a = await f.receiver("a"),
      foreign = join(f.root, "foreign.json"),
      slot = join(a.input, "server.json");
    await json(foreign, { type: "remote", url: "https://other" });
    await symlink(foreign, slot);
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/foreign/);
    await rm(slot);
    await writeFile(slot, "{}");
    await expect(admitMcpOffer(f.request)).rejects.toThrow(/not a symlink/);
  });
  it("an existing symlink follows updates while a separate hardlink retains its old inode bytes", async () => {
    const f = await fixture(),
      a = await f.receiver("a");
    await json(a.output, { old: true });
    await mkdir(resolve(a.client, ".."), { recursive: true });
    await symlink(a.output, a.client);
    const hard = a.client + ".hard";
    await link(a.output, hard);
    expect((await runMcpOffer(await admitMcpOffer(f.request), validator)).code).toBe(0);
    expect(await readFile(a.client, "utf8")).toContain("servers");
    expect(JSON.parse(await readFile(hard, "utf8"))).toEqual({ old: true });
  });
  it("retains previously disabled link spelling on refresh", async () => {
    const f = await fixture(),
      a = await f.receiver("a");
    expect((await runMcpOffer(await admitMcpOffer(f.request), validator)).code).toBe(0);
    await rename(join(a.input, "server.json"), join(a.input, "server.json.disabled"));
    expect((await runMcpOffer(await admitMcpOffer(f.request), validator)).code).toBe(0);
    expect(await readlink(join(a.input, "server.json.disabled"))).toBe(f.source);
  });
});
