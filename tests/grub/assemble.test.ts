import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { compileContributions, renderDropin } from "../../files/grub/assemble.ts";

void test("receiver merges settings, repeated arguments and rootflags without evaluating data", async () => {
  const root = await mkdtemp("/tmp/opencode/grub-unit-");
  try {
    const fragment = join(root, "defaults.cfg");
    const data = [
      {
        name: "00-local",
        value: {
          settings: { GRUB_TIMEOUT: 5, GRUB_DISTRIBUTOR: "operator's $(false)" },
          kernel: { set: { loglevel: 4 }, add: ["console=tty0", "console=ttyS0,115200n8"] },
        },
      },
      {
        name: "50-compression",
        value: {
          rootflags: {
            remove: ["ro", "subvolid"],
            set: { rw: true, compress: "zstd:5", subvol: "/vps/root" },
          },
        },
      },
      {
        name: "90-local",
        value: {
          settings: { GRUB_TIMEOUT: 8 },
          default_kernel: { remove: ["quiet"], set: { audit: "0" } },
        },
      },
    ];
    await writeFile(fragment, renderDropin(compileContributions(data)));
    const command = `set -eu
. "$1"
first="$GRUB_CMDLINE_LINUX|$GRUB_CMDLINE_LINUX_DEFAULT"
. "$1"
[ "$first" = "$GRUB_CMDLINE_LINUX|$GRUB_CMDLINE_LINUX_DEFAULT" ]
printf '%s\\n%s\\n%s\\n%s\\n' "$GRUB_CMDLINE_LINUX" "$GRUB_CMDLINE_LINUX_DEFAULT" "$GRUB_TIMEOUT" "$GRUB_DISTRIBUTOR"
`;
    const result = spawnSync("sh", ["-c", command, "test", fragment], {
      encoding: "utf8",
      env: {
        ...process.env,
        GRUB_CMDLINE_LINUX:
          'root=UUID=abc rootflags=ro,subvolid=7,space_cache=v2 loglevel=3 acpi_osi="Windows 2020"',
        GRUB_CMDLINE_LINUX_DEFAULT: "quiet rootflags=discard=async",
      },
    });
    assert.equal(result.status, 0, result.stderr);
    const [linux, normal, timeout, distributor] = result.stdout.trimEnd().split("\n");
    assert.match(linux!, /root=UUID=abc/);
    assert.match(linux!, /acpi_osi="Windows 2020"/);
    assert.match(linux!, /console=tty0 console=ttyS0,115200n8/);
    assert.equal(linux!.match(/rootflags=/g)?.length, 1);
    assert.match(
      linux!,
      /rootflags=space_cache=v2,discard=async,rw,compress=zstd:5,subvol=\/vps\/root/,
    );
    assert.doesNotMatch(linux!, /subvolid|loglevel=3/);
    assert.equal(normal, "audit=0");
    assert.equal(timeout, "8");
    assert.equal(distributor, "operator's $(false)");
  } finally {
    await rm(root, { recursive: true });
  }
});

void test("bad contribution data fails before shell publication", () => {
  for (const value of [
    { unknown: true },
    { settings: { GRUB_CMDLINE_LINUX: "unsafe" } },
    { kernel: { set: { rootflags: "compress=zstd:5" } } },
    { kernel: { add: ["bad token"] } },
    { rootflags: { set: { compress: "zstd:5,subvol=wrong" } } },
    { settings: { GRUB_TIMEOUT: "5\nfalse" } },
    { rootflags: { add: ["rw"] } },
  ])
    assert.throws(() => compileContributions([{ name: "bad", value }]));
});

void test("malformed foreign quoting aborts rather than corrupting cmdline", async () => {
  const root = await mkdtemp("/tmp/opencode/grub-quote-");
  try {
    const fragment = join(root, "defaults.cfg");
    await writeFile(
      fragment,
      renderDropin(
        compileContributions([{ name: "x", value: { kernel: { set: { audit: "1" } } } }]),
      ),
    );
    const result = spawnSync("sh", ["-c", '. "$1"', "test", fragment], {
      encoding: "utf8",
      env: { ...process.env, GRUB_CMDLINE_LINUX: 'acpi_osi="unterminated' },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unbalanced quoting/);
  } finally {
    await rm(root, { recursive: true });
  }
});
