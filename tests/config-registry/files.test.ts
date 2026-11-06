import { describe, expect, it } from "vitest";
import { mkdtemp, readlink, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileConsumers, fileProviders } from "../../runtime/configs/files/registry.ts";
import { register } from "../../runtime/registry/register.ts";
import { inspectRegistry, lookup } from "../../runtime/registry/read.ts";
import { explicitPolicy } from "../../runtime/registry/policy.ts";
import { administer } from "../../runtime/registry/admin.ts";

const offer = {
  version: 1,
  id: "resurrect.plugins",
  audience: "user",
  contract: "compfuzor.tmux.plugins/v1",
  files: [{ name: "80-resurrect.conf", source: { relative: "../../80-resurrect.conf" } }],
};
const receiver = {
  version: 1,
  id: "manager.plugins.user",
  audience: "user",
  accepts: { contract: "compfuzor.tmux.plugins/v1" },
  config: {
    definition: "tmux",
    recipe: "plugins",
    input: "plugins",
    context: "user",
    spec: { env: "UNSET_RECEIVER_SPEC" },
    runner: { path: "/not-installed/bin/config/run.sh" },
  },
  registration: "link",
};

describe("passive CONFIG file contracts", () => {
  it("validates only ownership/binding shape without resolving selectors or importing MCP semantics", () => {
    expect(fileProviders.decode(offer).files).toEqual(offer.files);
    expect(fileConsumers.decode(receiver).config).toEqual(receiver.config);
    expect(() => fileProviders.decode({ ...offer, records: [] })).toThrow("unknown");
    expect(() => fileProviders.decode({ ...offer, files: [] })).toThrow();
    expect(() =>
      fileProviders.decode({ ...offer, files: [...offer.files, ...offer.files] }),
    ).toThrow("duplicate");
    for (const name of ["../80.conf", "nested/80.conf", "80.conf.disabled", "", "80.conf\n"])
      expect(() =>
        fileProviders.decode({ ...offer, files: [{ ...offer.files[0], name }] }),
      ).toThrow();
    for (const contract of ["tmux", "compfuzor.tmux.plugins/v0", "name/v1\n", null])
      expect(() => fileProviders.decode({ ...offer, contract })).toThrow();
    for (const change of [
      { audience: "other" },
      { audience: ["user"] },
      { enabled: "false" },
      { version: 2 },
    ])
      expect(() => fileProviders.decode({ ...offer, ...change })).toThrow();
    expect(() =>
      fileConsumers.decode({
        ...receiver,
        accepts: { ...receiver.accepts, transports: ["local"] },
      }),
    ).toThrow("unknown");
    expect(() =>
      fileConsumers.decode({ ...receiver, config: { ...receiver.config, definition: "../other" } }),
    ).toThrow();
    expect(() =>
      fileConsumers.decode({ ...receiver, config: { ...receiver.config, context: "canonical" } }),
    ).toThrow();
    expect(() => fileConsumers.decode({ ...receiver, registration: "copy" })).toThrow();
  });

  it("reuses reference registration and administration without inspecting payload files/specs", async () => {
    const root = await mkdtemp("/tmp/opencode/config-file-contract-");
    try {
      for (const [domain, value] of [
        [fileProviders, offer],
        [fileConsumers, receiver],
      ] as const) {
        const source = join(root, value.id + ".json");
        await writeFile(source, JSON.stringify(value));
        const directory = join(root, domain.collection);
        const policy = explicitPolicy("user", [directory], directory);
        const request = { domain, source, policy };
        const published = await register<unknown>(request);
        expect(await readlink(published.destination)).toBe(source);
        expect(lookup(await inspectRegistry<unknown>(domain, policy), value.id).state).toBe(
          "active",
        );
        await administer<unknown>({ domain, policy, id: value.id, action: "disable" });
        expect(await register<unknown>(request)).toMatchObject({
          disposition: "current",
          participation: "disabled",
        });
        expect(lookup(await inspectRegistry<unknown>(domain, policy), value.id).state).toBe(
          "disabled",
        );
        const system = explicitPolicy("system", [join(root, "system")], join(root, "system"));
        await expect(register<unknown>({ ...request, policy: system })).rejects.toThrow("audience");
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
