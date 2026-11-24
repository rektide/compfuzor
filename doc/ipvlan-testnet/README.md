---
type: Runbook
title: Isolated IPvlan testnet
description: Stage and review a rootless, reusable Linux testnet and replay ranked IPv4 connected routes.
resource: /doc/ipvlan-testnet/README.md
status: draft
updated: {at: 2026-11-24, by: "model:openai/gpt-6.2-sol#high"}
sources:
  - resource: "opencode://ses_df3c8b274ffe1AX0eetuZqf8OY"
    title: Scratch-only staging, rootless topology implementation, and ranked scenario
  - resource: "opencode://ses_df4865193ffeb0LIiWP8E8PMRy"
    title: Independent review and approved rootless run verifying route withdrawal, TCP source selection, and teardown
  - resource: https://github.com/systemd/systemd/blob/v262/src/shared/ipvlan-util.c
    title: Case-sensitive systemd 262 IPvlan mode values
---

# Isolated IPvlan testnet

**Stage and review first. Do not run the testnet until the operator gives the
go-ahead.** The playbook is scratch-only. The kernel experiment and the
networkd render use the same inventory, but are different evidence: the kernel
experiment uses `ip`, and the networkd files are inert and never loaded by this
kit. Nothing here changes the production LAN. See the separate [Workhorse
host preflight and console recovery](host-preflight.md) for that host's
baseline and what to do if its real networking changes unexpectedly.

## Stage and inspect (no activation)

Use the repo's local Ansible connector. This `.opt.pb` is deliberately
scratch-only rather than the usual `/opt` deployment. It visits only
`localhost`, uses no privilege escalation, and does not install packages,
services, or links. The scratch root must already exist, be user-owned and
`0700`. Node **24 or newer** runs the TypeScript natively; there is no npm
install/build step. From the checkout, as an ordinary user:

```sh
mkdir -p .test-agent
SCRATCH=$(mktemp -d "$PWD/.test-agent/ipvlan-testnet.XXXXXX")
ansible-playbook -i 'localhost,' -c local ipvlan-testnet.opt.pb \
  --check -e "IPVLAN_TESTNET_SCRATCH=$SCRATCH"
ansible-playbook -i 'localhost,' -c local ipvlan-testnet.opt.pb \
  -e "IPVLAN_TESTNET_SCRATCH=$SCRATCH"
# Use the exact `Staged at …` path printed by Ansible:
STAGE="$SCRATCH/ipvlan-testnet.REPLACE_WITH_PRINTED_SUFFIX"
LAB="$STAGE/bin/ipvlan-testnet.ts"
REVIEW="$SCRATCH/review"
"$LAB" plan --name ranked --state-dir "$SCRATCH" --output "$REVIEW"
"$LAB" render --name ranked --state-dir "$SCRATCH" --output "$REVIEW"
cat "$REVIEW/PLAN.json"
```

`plan` prints JSON and does not write. `render` writes the same plan and the
files below to a **new** output directory under a private user-owned parent;
it refuses to overwrite an existing review. Neither command creates a
namespace or a keeper, contacts network services, queries host network
inventory, or puts anything in the system network config directories.

Review the exact inventory, file bytes, and manifest/digests before approving
any run. The kit is `$STAGE/{README.md,bin/*}`; links to companion guides in
the staged README resolve from `doc/ipvlan-testnet/` in the checkout. The
review tree is:

```text
PLAN.json                                    all paths, desired ranking, digests, teardown
inventory.json                               inventory actually rendered
networkd/node/10-lab-uplink.network          Name=lab-uplink, Kind=veth, static lease surrogate
networkd/node/10-lab-uplink.network.d/
  20-ranked-ipvlan.conf                       three IPVLAN= attachments for that parent only
networkd/node/20-lab-{node,test,dns}.netdev    Kind=ipvlan, Mode=L2
networkd/node/20-lab-{node,test,dns}.network   exact Name=/Kind= and [Address] RouteMetric=
networkd/peer/10-lab-peer.network            exact Name=lab-peer, Kind=veth, peer /22
```

The files use `[Address] RouteMetric=` with `AddPrefixRoute=yes`, not an
explicit `[Route]`. DHCP, router advertisements, and link-local assignment
are disabled in these review files. The parent address is a **static lease
surrogate**, not a DHCP server/client test. No `[Route]`, `PreferredSource=`,
policy routing, `/32` aliases, DNS service, Cilium or NFS are involved. The
`dns` role is an address label. Host destinations: **none**. Do not copy these
files to `/etc/systemd/network`, `/run/systemd/network` or a vendor directory.

## What will run, only after approval

| Side | Link | Synthetic IPv4 | Connected-route metric on node |
|---|---|---|---:|
| node | `lab-node` (IPvlan L2) | `198.18.1.8/22` | 100 |
| node | `lab-test` (IPvlan L2) | `198.18.1.9/22` | 500 |
| node | `lab-dns` (IPvlan L2) | `198.18.1.2/22` | 600 |
| node | `lab-uplink` (veth parent) | `198.18.0.172/22` | 1024 |
| peer | `lab-peer` (other veth end) | `198.18.1.7/22` | — |

These are benchmark-only addresses in `198.18.0.0/15`. `up` creates just
`lo` and a veth endpoint in each of two new network namespaces in one new
user namespace. There is no host-side veth, uplink attachment, gateway,
forwarding or NAT. Use another `--name` for another experiment, with or without
addresses/IPvlan. In a reviewed alternate JSON inventory, use one aligned
benchmark `/22`, distinct usable addresses, and strictly increasing integer
metrics (node < test < DNS < parent). `--inventory` selects that JSON; it
never reads a live host inventory.

For runtime, Linux must permit unprivileged user and network namespaces. To
avoid intentional module loading, the CLI checks that veth and IPvlan are
built in (`modules.builtin`) or already loaded (visible in `/sys/module`); it
will not load them. Use util-linux `unshare`, `nsenter`, `flock`, iproute2
with JSON output, address metrics and `ip link ... netns NETNSFILE` support,
and `ping` (iputils flags). The isolation check compares the caller's
`/proc/self/ns` captured before unshare with the keeper namespaces, not
`/proc/1/ns`. Entry pins those proc handles, checks their identities, and
checks again after entering; unsupported namespace operations must fail,
not retry as root. **Never use sudo.**

Only for the later approved run, using the exact reviewed inventory:

```sh
"$LAB" up --run-isolated --name ranked --state-dir "$SCRATCH"
"$LAB" status --name ranked --state-dir "$SCRATCH"
"$LAB" exec --run-isolated --name ranked --state-dir "$SCRATCH" node -- ip -br link
"$LAB" exec --run-isolated --name ranked --state-dir "$SCRATCH" peer -- ip -br link
"$LAB" apply --run-isolated --name ranked --state-dir "$SCRATCH" --inventory "$REVIEW/inventory.json"
"$LAB" check --run-isolated --name ranked --state-dir "$SCRATCH" --inventory "$REVIEW/inventory.json"
# Repeat up (same identities) and check (same ranking) to verify reuse.
"$LAB" up --run-isolated --name ranked --state-dir "$SCRATCH"
"$LAB" check --run-isolated --name ranked --state-dir "$SCRATCH" --inventory "$REVIEW/inventory.json"
```

`exec … node|peer -- COMMAND …` passes command argv through unchanged, even
child flags, empty strings, and another `--`. Use an explicit shell command
like `… peer -- bash --noprofile --norc` for an interactive terminal. Keepers
hold the two namespaces across commands independent of the invoking terminal;
after reboot use `up` to recreate them. `status` gives keeper identity and the
runtime directory/log path. `--state-dir` defaults to `$XDG_RUNTIME_DIR`; using
the same explicit scratch directory keeps all session files in one place.

`check` emits one JSON object per result: `explicit-bind` (both directions for
each child); `selected` (`ip route get` device and source and successful
unbound ping for node, test, DNS, parent); and `restored` (all four automatic
kernel prefix routes back, node winning again). Fall-through is exercised by
removing links one at a time, **not adding routes**. Incompatible prior changes
or metrics are errors instead of being silently overwritten. The check tries
to restore withdrawals on failure; if interrupted, reapply that inventory or
tear the lab down. Use separate lab names for other experiments, and don't
change the ranked interfaces from a separate `exec` while `check` is running.

For a second experiment on the same topology, [observe which source a TCP
peer sees](peer-source.md) for a default connection and one bound to an alias.

## Teardown and recovery

1. Exit every `exec` shell and stop any helper/server started inside it; such
   processes can keep their private namespace alive after the keeper stops.
   If startup or the test failed, first save `keeper.log` from the path in
   `status` if you need it for review.
2. Stop only this named lab with the same state root:

   ```sh
   "$LAB" down --name ranked --state-dir "$SCRATCH"
   "$LAB" status --name ranked --state-dir "$SCRATCH"
   ```

   `down` asks its private control socket to stop the keeper and removes this
   lab's socket/log and empty session directory. It is safe to repeat; status
   should report `active: false`. The empty boot-scoped state root can remain.
   With no lab processes, the kernel releases both namespaces and their
   interfaces. Staged files and the render remain available for review/replay.
3. If a stale-state guard or timeout fires, keep the log and report the state
   path and `status`; do not kill a guessed PID, invoke `ip netns delete`, or
   reload any host service. There is no host link/config cleanup to do for a
   normal testnet run. If actual Workhorse host networking changed, use the
   independently reviewed [host recovery instructions](host-preflight.md),
   not the lab teardown.

## Evidence and limits

- **Verified 2026-11-24**, using the staged TypeScript CLI (runtime commit
  `6dc5134d`). Two checks in the same rootless session withdrew the IPvlan
  links one by one. Both times the kernel selected node (100), test (500),
  DNS (600), then parent (1024); restoring the links restored node. All three
  aliases exchanged packets with the peer, which also reported `.8` for an
  unbound TCP connection and `.2` and `.9` for explicitly bound ones.
  `down` left the lab inactive and removed its session directory. Workhorse's
  physical address prefixes, IPv4 routes and networkd files matched preflight.
- When replaying on an older staged CLI, restage from this revision or later:
  rootless `nsenter` must preserve the already-mapped credentials; iproute2
  reports an unaddressed IPv4 link as `[]`; and IPvlan ownership tags must be
  set after link creation. The networkd files and inventory did not change
  during these fixes. Run the mocked regression checks separately with
  `node --test tests/ipvlan-testnet/preview.test.ts`.
- This is network namespace isolation, **not** a filesystem or IPC sandbox.
  `exec` sees the operator's files and filesystem Unix sockets, including
  host `/run`; use trusted test commands only. The kit never invokes
  `systemctl`, `networkctl`, or a networkd daemon. An actual networkd load
  test needs a separate reviewed harness (preferably a disposable VM, or a
  verified private mount namespace with isolated `/run`, D-Bus, config trees,
  and daemon state). Starting networkd with only a private netns would leave
  those host paths exposed and is **not** supported by this kit.
