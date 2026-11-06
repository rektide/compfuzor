import { afterEach, expect, test, vi } from "vitest";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "yaml";
import {
  activationHealthy,
  installActivation,
  resolveActivation,
  runCommand,
  zshQuote,
  type Activation,
  type ZimCanonical,
} from "../../files/zim/activation.ts";

const repository = resolve(import.meta.dirname, "../..");
const scratch = join(repository, ".test-agent/zim-substitution");
const temporary: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture(playbook = "zim.opt.pb"): Promise<{
  activation: Activation;
  canonical: ZimCanonical;
  root: string;
}> {
  await mkdir(scratch, { recursive: true });
  await writeFile(
    join(scratch, "README.md"),
    "# Zim substitution scratch\n\nDisposable loader projection tests use the real block-in-file CLI and Zsh. No live startup files are modified.\n",
  );
  const root = await mkdtemp(join(scratch, "projection-"));
  temporary.push(root);
  // Match the playbook's dependency-free deployment, not a global pnpm
  // wrapper that might invoke tsx (and its Unix-socket path-length limit).
  const command = process.env.CONFIG_BLOCK_IN_FILE
    ? zshQuote(process.env.CONFIG_BLOCK_IN_FILE)
    : `${zshQuote(process.execPath)} ${zshQuote(join(homedir(), "src/block-in-file/dist/block-in-file.standalone.mjs"))}`;
  const executable = join(root, "block-in-file");
  await writeFile(
    executable,
    `#!/bin/sh\nprintf '%s\\n' "$1" >> ${zshQuote(join(root, "block-operations.log"))}\nexec ${command} "$@"\n`,
  );
  await chmod(executable, 0o755);
  vi.stubEnv("CONFIG_BLOCK_IN_FILE", executable);
  const privateTmp = join(root, "tmp with spaces");
  await mkdir(privateTmp);
  vi.stubEnv("TMPDIR", privateTmp);
  const contextRoot = join(
    root,
    'context\'s "quoted" $HOME ${COMPFUZOR_ZIM_TEMPLATE_CONTROLLER} \\',
  );
  const activation: Activation = {
    name: "test",
    spec: {
      config: "test",
      scope: "user",
      loader_root: { path: contextRoot },
      zimrc_home: { path: contextRoot },
      zimenv_home: { path: contextRoot },
      registry: { path: contextRoot },
    },
    configSpec: { version: 2, defaultContext: "test", configs: {} },
    zimrc: join(contextRoot, "config/zimrc"),
    zimenv: join(contextRoot, "config/zimenv"),
    loaderRoot: join(contextRoot, "startup"),
    zimrcHome: join(contextRoot, "cache/zimrc"),
    zimenvHome: join(contextRoot, "cache/zimenv"),
    registry: join(contextRoot, "registry"),
    wireRemove: [],
  };
  const canonical: ZimCanonical = {
    zimrc: join(root, "canonical/zimrc"),
    zimenv: join(root, "canonical/zimenv"),
    zimrcLegacy: [join(contextRoot, "old rc"), join(contextRoot, "old rc")],
    zimenvLegacy: [join(contextRoot, "old env")],
    zimrcLoaderTemplate: join(root, "zimrc template.zsh"),
    zimenvLoaderTemplate: join(root, "zimenv template.zsh"),
    controller: join(contextRoot, "controller.zsh"),
    emergencyModule: join(contextRoot, "emergency.zsh"),
    registry: activation.registry,
    blockPrefix: "test-zim",
  };
  const [definition] = parse(await readFile(join(repository, playbook), "utf8")) as Array<{
    vars: { ETC_FILES: Array<{ name: string; content: string }> };
  }>;
  const sentinel =
    "# preserve: $ZIM_HOME ${ZIM_CONFIG_FILE} ${ZIM_HOME:-fallback} $COMPFUZOR_ZIM_TEMPLATE_UNRELATED\n";
  await mkdir(join(contextRoot, "config"), { recursive: true });
  await Promise.all([
    ...(["zimrc", "zimenv"] as const).map(async (channel) => {
      const template = definition.vars.ETC_FILES.find((file) => file.name === `${channel}.zsh`);
      if (!template) throw new Error(`missing ${channel} in ${playbook}`);
      await writeFile(canonical[`${channel}LoaderTemplate`], template.content + sentinel);
      await writeFile(activation[channel], `# ${channel} config\n`);
    }),
    writeFile(
      canonical.controller,
      `mkdir -p -- "$ZIM_HOME"
print -r -- 'print -rl -- "$ZIM_HOME" "$ZIM_CONFIG_FILE"' > "$ZIM_HOME/init.zsh"
zimfw() { :; }
`,
    ),
    writeFile(canonical.emergencyModule, "print -r -- emergency\n"),
  ]);
  // Even defined runtime variables must survive projection, while the exact
  // template values above take precedence over inherited template variables.
  vi.stubEnv("ZIM_HOME", "hostile-home");
  vi.stubEnv("ZIM_CONFIG_FILE", "hostile-config");
  vi.stubEnv("COMPFUZOR_ZIM_TEMPLATE_CONTROLLER", "hostile-controller");
  vi.stubEnv("COMPFUZOR_ZIM_TEMPLATE_UNRELATED", "must-not-expand");
  return { activation, canonical, root };
}

async function readBlock(file: string, channel: string): Promise<Buffer> {
  const result = await runCommand(
    process.env.CONFIG_BLOCK_IN_FILE || "block-in-file",
    ["--read", "-n", `test-zim-${channel}`, file],
    true,
  );
  expect(result.code, result.stderr.toString()).toBe(0);
  return result.stdout;
}

async function source(file: string, env: NodeJS.ProcessEnv = {}): Promise<string[]> {
  const result = await runCommand("zsh", ["-dfc", `source ${zshQuote(file)}`], true, undefined, {
    ...process.env,
    ZIM_HOME: "",
    ZIM_CONFIG_FILE: "",
    ZIM_ENV_HOME: "",
    ZIM_ENV_CONFIG: "",
    COMPFUZOR_EMERGENCY: "0",
    ...env,
  });
  expect(result.code, result.stderr.toString()).toBe(0);
  return result.stdout.toString().trimEnd().split("\n");
}

test.each(["zim.opt.pb"])(
  "%s: upstream projection preserves runtime expressions, literal paths, overrides, and health bytes",
  async (playbook) => {
    const { activation, canonical, root } = await fixture(playbook);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await installActivation(activation, canonical);
    expect((await readFile(join(root, "block-operations.log"), "utf8")).trim().split("\n")).toEqual(
      ["--render-input", "--render-input", "-n", "-n"],
    );
    for (const channel of ["zimenv", "zimrc"] as const) {
      const startup = join(activation.loaderRoot, channel === "zimrc" ? ".zshrc" : ".zshenv");
      const body = await readBlock(startup, channel);
      expect(body.toString()).toContain(
        "# preserve: $ZIM_HOME ${ZIM_CONFIG_FILE} ${ZIM_HOME:-fallback} $COMPFUZOR_ZIM_TEMPLATE_UNRELATED",
      );
      expect(body.toString()).not.toContain("hostile-");
      expect(body.toString()).not.toContain("must-not-expand");
      expect(await source(startup)).toEqual([activation[`${channel}Home`], activation[channel]]);
      const homeKey = channel === "zimrc" ? "ZIM_HOME" : "ZIM_ENV_HOME";
      const configKey = channel === "zimrc" ? "ZIM_CONFIG_FILE" : "ZIM_ENV_CONFIG";
      expect(await source(startup, { [configKey]: canonical[`${channel}Legacy`][0] })).toEqual([
        activation[`${channel}Home`],
        activation[channel],
      ]);
      const overrideHome = join(root, "override cache");
      const overrideConfig = join(root, "override config");
      await mkdir(overrideHome, { recursive: true });
      await writeFile(overrideConfig, "# override\n");
      await writeFile(
        join(overrideHome, "init.zsh"),
        'print -rl -- "$ZIM_HOME" "$ZIM_CONFIG_FILE"\n',
      );
      expect(
        await source(startup, { [homeKey]: overrideHome, [configKey]: overrideConfig }),
      ).toEqual([overrideHome, overrideConfig]);
    }
    const envStartup = join(activation.loaderRoot, ".zshenv");
    const noLeak = await runCommand(
      "zsh",
      [
        "-dfc",
        `
unset ZIM_HOME ZIM_CONFIG_FILE ZIM_ENV_HOME ZIM_ENV_CONFIG
source ${zshQuote(envStartup)} > /dev/null
[[ -z \${ZIM_HOME+x} && -z \${ZIM_CONFIG_FILE+x} ]]
(( ! $+functions[zimfw] ))
`,
      ],
      true,
      undefined,
      { ...process.env, COMPFUZOR_EMERGENCY: "0" },
    );
    expect(noLeak.code, noLeak.stderr.toString()).toBe(0);
    expect(
      await source(join(activation.loaderRoot, ".zshrc"), { COMPFUZOR_EMERGENCY: "1" }),
    ).toEqual(["emergency"]);
    const beforeStat = await stat(join(activation.loaderRoot, ".zshrc"));
    expect(await activationHealthy(activation, canonical)).toBe(true);
    expect((await stat(join(activation.loaderRoot, ".zshrc"))).mtimeMs).toBe(beforeStat.mtimeMs);
    expect(
      log.mock.calls.filter(([message]) => String(message).includes("loader: ok:")),
    ).toHaveLength(2);
    const before = await readFile(join(activation.loaderRoot, ".zshrc"));
    await installActivation(activation, canonical);
    expect(await readFile(join(activation.loaderRoot, ".zshrc"))).toEqual(before);
    expect(await readdir(join(root, "tmp with spaces"))).toEqual([]);
  },
);

test.each(["", "\n", "\n\n", "\r\n\r\n"])(
  "render-only projection and install/read agree on template boundary bytes (%j)",
  async (ending) => {
    const { activation, canonical, root } = await fixture();
    vi.spyOn(console, "log").mockImplementation(() => {});
    for (const template of [canonical.zimenvLoaderTemplate, canonical.zimrcLoaderTemplate]) {
      const body = (await readFile(template, "utf8")).trimEnd();
      await writeFile(template, body + ending);
    }
    await installActivation(activation, canonical);
    expect(await activationHealthy(activation, canonical)).toBe(true);
    if (ending === "\n\n") {
      const body = await readBlock(join(activation.loaderRoot, ".zshrc"), "zimrc");
      expect(body.toString().endsWith("\n")).toBe(true);
    }
    expect(await readdir(join(root, "tmp with spaces"))).toEqual([]);
  },
);

test("render-only preflight and health do not require a projection temporary directory", async () => {
  const { activation, canonical, root } = await fixture();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const notDirectory = join(root, "not-a-temporary-directory");
  await writeFile(notDirectory, "must remain unchanged\n");
  vi.stubEnv("TMPDIR", notDirectory);
  await installActivation(activation, canonical);
  expect(await activationHealthy(activation, canonical)).toBe(true);
  expect(await readFile(notDirectory, "utf8")).toBe("must remain unchanged\n");
  expect(await readdir(join(root, "tmp with spaces"))).toEqual([]);
});

test("dotfile wiring honors the caller's ZDOTDIR through suffix selectors", async () => {
  vi.stubEnv("HOME", "/home/suffix-test");
  vi.stubEnv("XDG_CONFIG_HOME", "/home/suffix-test/.config");
  vi.stubEnv("ZDOTDIR", "/alternate zdot");
  const selectorSpec: Parameters<typeof resolveActivation>[2] = {
    version: 2,
    defaultContext: "user",
    configs: {
      zimrc: { output: "/canonical/zimrc", inputs: [] },
      zimenv: { output: "/canonical/zimenv", inputs: [] },
    },
    contexts: {
      user: {
        scope: "user",
        root: { path: "${XDG_CONFIG_HOME}" },
        subpath: "zsh",
        configs: {
          zimrc: {
            output: { env: "ZIM_CONFIG_FILE", default: { relative: "zimrc" } },
            inputs: [],
          },
          zimenv: {
            output: { env: "ZIM_ENV_CONFIG", default: { relative: "zimenv" } },
            inputs: [],
          },
        },
      },
    },
  };
  const zimSpec: Parameters<typeof resolveActivation>[1] = {
    version: 2,
    defaultContext: "user",
    contexts: {
      user: {
        config: "user",
        scope: "user",
        loader_root: { path: "${XDG_CONFIG_HOME}/zsh/startup" },
        zimrc_home: { path: "${HOME}/.cache/zim" },
        zimenv_home: { path: "${HOME}/.cache/zim-env" },
        registry: { path: "${XDG_CONFIG_HOME}/zsh/zimfw.conf" },
        zshenv: { env: "ZDOTDIR", default: { path: "${HOME}" }, suffix: ".zshenv" },
        zshrc: { env: "ZDOTDIR", default: { path: "${HOME}" }, suffix: ".zshrc" },
        wire_remove: ["^zim2-main-zimenv$", "^zim2-main-zimrc$"],
      },
    },
    canonical: {
      zimrc: "/canonical/zimrc",
      zimenv: "/canonical/zimenv",
      zimrcLegacy: [],
      zimenvLegacy: [],
      zimrcLoaderTemplate: "/canonical/zimrc.zsh",
      zimenvLoaderTemplate: "/canonical/zimenv.zsh",
      controller: "/canonical/controller.zsh",
      emergencyModule: "/canonical/emergency.zsh",
      registry: "/canonical/zimrc",
      blockPrefix: "zim-main",
    },
  };
  const bound = resolveActivation("user", zimSpec, selectorSpec);
  expect(bound.zshenv).toBe("/alternate zdot/.zshenv");
  expect(bound.zshrc).toBe("/alternate zdot/.zshrc");
  expect(bound.loaderRoot).toBe("/home/suffix-test/.config/zsh/startup");
  expect(bound.registry).toBe("/home/suffix-test/.config/zsh/zimfw.conf");
  vi.stubEnv("ZDOTDIR", "");
  const homeBound = resolveActivation("user", zimSpec, selectorSpec);
  expect(homeBound.zshenv).toBe("/home/suffix-test/.zshenv");
  expect(homeBound.zshrc).toBe("/home/suffix-test/.zshrc");
});

test("wiring migrates same-named and numbered blocks without touching neighbors", async () => {
  const { activation, canonical } = await fixture();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const zdotdir = join(activation.loaderRoot, "..", "zdot");
  await mkdir(zdotdir, { recursive: true });
  const zshenvFile = join(zdotdir, ".zshenv");
  const zshrcFile = join(zdotdir, ".zshrc");
  // Old revision shape: a same-named marker block wiring the whole inline
  // loader (the pre-promotion blocks carry the deployment's own block
  // names), beside an unrelated deployment's block that must survive.
  await writeFile(
    zshenvFile,
    [
      "# test-zim-zimenv start",
      "# source: <STDIN>",
      "# Context loader template projected by bin/zim/install.mjs.",
      "[[ ${COMPFUZOR_EMERGENCY:-0} == 1 ]] && return",
      "# test-zim-zimenv end",
      "# ssh-agent-main start",
      "export SSH_AUTH_SOCK=keep",
      "# ssh-agent-main end",
    ].join("\n") + "\n",
  );
  // Numbered zim2 deployment shape: source-line blocks under its own names.
  await writeFile(
    zshrcFile,
    [
      "# zim2-main-zimrc start",
      `source '/home/example/.config/zsh/zim2/startup/.zshrc'`,
      "# zim2-main-zimrc end",
      "export UNRELATED=1",
    ].join("\n") + "\n",
  );
  const wired: Activation = {
    ...activation,
    zshenv: zshenvFile,
    zshrc: zshrcFile,
    wireRemove: ["^zim2-main-zimenv$", "^zim2-main-zimrc$"],
  };
  await installActivation(wired, canonical);
  const expectedEnv = `source ${zshQuote(join(wired.loaderRoot, ".zshenv"))}`;
  const expectedRc = `source ${zshQuote(join(wired.loaderRoot, ".zshrc"))}`;
  const envBlock = await readBlock(zshenvFile, "zimenv");
  const rcBlock = await readBlock(zshrcFile, "zimrc");
  expect(envBlock.toString().replace(/\r?\n$/, "")).toBe(expectedEnv);
  expect(rcBlock.toString().replace(/\r?\n$/, "")).toBe(expectedRc);
  const envText = await readFile(zshenvFile, "utf8");
  const rcText = await readFile(zshrcFile, "utf8");
  // The numbered zim2 wiring is gone; the neighbor block survives.
  expect(envText).not.toContain("zim2-main");
  expect(rcText).not.toContain("zim2-main");
  expect(envText).toContain("export SSH_AUTH_SOCK=keep");
  expect(envText).not.toContain("projected by bin/zim/install.mjs");
  expect(rcText).toContain("export UNRELATED=1");
  expect(envText.match(/# test-zim-zimenv start/g)).toHaveLength(1);
  expect(rcText.match(/# test-zim-zimrc start/g)).toHaveLength(1);
  // Reinstall is idempotent: same-named blocks are replaced in place.
  const before = await readFile(zshenvFile);
  await installActivation(wired, canonical);
  expect(await readFile(zshenvFile)).toEqual(before);
  expect((await readFile(zshenvFile, "utf8")).match(/# test-zim-zimenv start/g)).toHaveLength(1);
  expect((await runCommand("zsh", ["-n", zshenvFile], true)).code).toBe(0);
});

test.each(["missing", "malformed"])(
  "%s template fails before either loader changes; status reports drift",
  async (failure) => {
    const { activation, canonical, root } = await fixture();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await installActivation(activation, canonical);
    const startup = [join(activation.loaderRoot, ".zshenv"), join(activation.loaderRoot, ".zshrc")];
    const before = await Promise.all(startup.map((file) => readFile(file)));
    await writeFile(canonical.zimenvLoaderTemplate, "# valid changed loader\n");
    if (failure === "missing") await unlink(canonical.zimrcLoaderTemplate);
    else await writeFile(canonical.zimrcLoaderTemplate, "if [[ broken\n");
    await expect(installActivation(activation, canonical)).rejects.toThrow(
      canonical.zimrcLoaderTemplate,
    );
    expect(await Promise.all(startup.map((file) => readFile(file)))).toEqual(before);
    expect(await activationHealthy(activation, canonical)).toBe(false);
    expect(
      log.mock.calls.some(([message]) =>
        String(message).includes("loader template is missing or invalid"),
      ),
    ).toBe(true);
    expect(await readdir(join(root, "tmp with spaces"))).toEqual([]);
  },
);
