import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adoptConfig } from "../../files/opencode/adopt-config.ts";

let root: string;
let server: string;
let cli: string;
let destination: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "opencode-adopt-test-"));
  server = join(root, "server.json");
  cli = join(root, "cli.json");
  destination = join(root, "capture");
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const readJson = async (path: string) =>
  JSON.parse(await readFile(join(destination, path), "utf8"));
async function sources(s: unknown, c: unknown) {
  await writeFile(server, JSON.stringify(s, null, 3) + "\n\n");
  await writeFile(cli, JSON.stringify(c, null, 1) + "\n");
}

describe("strict personal configuration capture", () => {
  it("splits native facets, preserves exact bytes, order, private modes and secret-bearing values only in private files", async () => {
    const perms = [
      { action: "*", resource: "*", effect: "ask" },
      { action: "shell", resource: "git *", effect: "allow" },
    ];
    const plugins = ["first", { package: "second", options: { a: 1 } }];
    await sources(
      {
        update: "notify",
        model: "openai/gpt-6.1#high",
        default_agent: "build",
        custom: { x: 1 },
        providers: { example: { settings: { apiKey: "private" } } },
        permissions: perms,
        plugins,
        mcp: {
          timeout: { execution: 19 },
          servers: {
            alpha: {
              type: "remote",
              url: "https://example.org",
              headers: { Authorization: "secret" },
              disabled: false,
            },
          },
        },
      },
      { theme: "dark", keybinds: { a: "ctrl+a", b: "ctrl+b" }, plugins },
    );
    const originalServer = await readFile(server),
      originalCli = await readFile(cli);
    const receipt = await adoptConfig({ server, cli, destination });
    expect(await readFile(join(destination, "archive/opencode.json"))).toEqual(originalServer);
    expect(await readFile(join(destination, "archive/cli.json"))).toEqual(originalCli);
    expect(await readJson("server/facets/90-personal.json")).toEqual({
      update: "notify",
      model: "openai/gpt-6.1#high",
      default_agent: "build",
      custom: { x: 1 },
      mcp: { timeout: { execution: 19 } },
    });
    expect(await readJson("server/providers/example.json")).toEqual({
      settings: { apiKey: "private" },
    });
    expect(await readJson("server/permissions/90-personal.json")).toEqual(perms);
    expect(await readJson("server/plugins/90-personal.json")).toEqual(plugins);
    expect(await readJson("cli/plugins/90-personal.json")).toEqual(plugins);
    expect(await readJson("cli/facets/90-personal.json")).toEqual({
      theme: "dark",
      keybinds: { a: "ctrl+a", b: "ctrl+b" },
    });
    expect(await readJson("server/mcp/alpha.json.disabled")).toEqual({
      type: "remote",
      url: "https://example.org",
      headers: { Authorization: "secret" },
    });
    expect(JSON.stringify(receipt)).not.toContain("secret");
    expect(JSON.stringify(await readJson("manifest.json"))).not.toContain("private");
    expect((await stat(destination)).mode & 0o777).toBe(0o700);
    for (const path of receipt.paths) expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(join(destination, "server/mcp"))).toEqual(["alpha.json.disabled"]);
  });

  it("migrates bounded legacy records, permissions and plugins, respecting native precedence and tombstones", async () => {
    await sources(
      {
        autoupdate: false,
        server: { port: 123 },
        keybinds: { old: "value" },
        permission: {
          "*": "ask",
          bash: { "git *": "allow", "rm *": "deny" },
          write: "allow",
          doom_loop: "ask",
        },
        plugin: ["first", ["second", { enabled: true }]],
        mcp: {
          old: {
            type: "local",
            command: ["npx", "one"],
            environment: { TOKEN: "literal" },
            enabled: true,
            timeout: 30000,
          },
          replaced: { type: "local", command: ["old"] },
          gone: { enabled: false },
          servers: {
            replaced: {
              type: "remote",
              url: "https://new",
              oauth: {
                clientId: "abc",
                clientSecret: "secret",
                callbackPort: 123,
                redirectUri: "http://localhost",
                scope: "x",
              },
              disabled: false,
            },
          },
        },
      },
      { keybinds: { current: "yes" } },
    );
    const receipt = await adoptConfig({ server, cli, destination });
    expect(await readJson("server/facets/90-personal.json")).toEqual({ update: "disable" });
    expect(await readJson("server/permissions/90-personal.json")).toEqual([
      { action: "*", resource: "*", effect: "ask" },
      { action: "shell", resource: "git *", effect: "allow" },
      { action: "shell", resource: "rm *", effect: "deny" },
      { action: "edit", resource: "*", effect: "allow" },
    ]);
    expect(await readJson("server/plugins/90-personal.json")).toEqual([
      "first",
      { package: "second", options: { enabled: true } },
    ]);
    expect(await readJson("server/mcp/old.json.disabled")).toEqual({
      type: "local",
      command: ["npx", "one"],
      environment: { TOKEN: "literal" },
      timeout: { startup: 30000, catalog: 30000, execution: 30000 },
    });
    expect(await readJson("server/mcp/replaced.json.disabled")).toEqual({
      type: "remote",
      url: "https://new",
      oauth: {
        client_id: "abc",
        client_secret: "secret",
        callback_port: 123,
        redirect_uri: "http://localhost",
        scope: "x",
      },
    });
    expect(receipt.tombstones).toEqual(["gone"]);
    expect(receipt.retiredKeys).toContain("permission.doom_loop");
    expect(await readdir(join(destination, "server/mcp"))).toEqual([
      "old.json.disabled",
      "replaced.json.disabled",
    ]);
    expect(await readJson("cli/facets/90-personal.json")).toEqual({ keybinds: { current: "yes" } });
  });

  it("appends native permissions and plugins after legacy entries, preserving order", async () => {
    await sources(
      {
        plugins: ["native"],
        plugin: ["legacy"],
        permissions: [{ action: "shell", resource: "git *", effect: "ask" }],
        permission: { bash: "deny", write: "allow", patch: "ask", task: "deny", "*": "allow" },
      },
      {},
    );
    await adoptConfig({ server, cli, destination });
    expect(await readJson("server/plugins/90-personal.json")).toEqual(["legacy", "native"]);
    expect(await readJson("server/permissions/90-personal.json")).toEqual([
      { action: "shell", resource: "*", effect: "deny" },
      { action: "edit", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "ask" },
      { action: "subagent", resource: "*", effect: "deny" },
      { action: "*", resource: "*", effect: "allow" },
      { action: "shell", resource: "git *", effect: "ask" },
    ]);
  });

  it("refuses existing destination and leaves it unchanged", async () => {
    await sources({}, {});
    await writeFile(destination, "keep");
    await expect(adoptConfig({ server, cli, destination })).rejects.toThrow(
      "destination already exists",
    );
    expect(await readFile(destination, "utf8")).toBe("keep");
  });

  it.each([
    ["malformed", "{ invalid", "{}"],
    ["malformed cli", "{}", "// comment\n{}"],
    ["legacy provider", '{"provider":{"x":{}}}', "{}"],
    ["unsafe server name", '{"mcp":{"../escape":{"type":"local","command":["x"]}}}', "{}"],
    [
      "unknown oauth",
      '{"mcp":{"a":{"type":"remote","url":"https://x","oauth":{"unknown":"x"}}}}',
      "{}",
    ],
  ])("fails before writing for %s", async (_name, serverText, cliText) => {
    await writeFile(server, serverText);
    await writeFile(cli, cliText);
    await expect(adoptConfig({ server, cli, destination })).rejects.toThrow();
    expect(await readdir(root)).toEqual(["cli.json", "server.json"]);
  });
});
