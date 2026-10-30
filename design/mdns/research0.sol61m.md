---
type: Research
title: Fleet mDNS migration — resolved capabilities and Avahi application gaps
description: Repository inventory, version-checked DNS-SD capability map, consumer alternatives, and a proposed fleet playbook shape.
resource: /design/mdns/research0.sol61m.md
status: draft
author: model:openai/gpt-6.1-sol#medium
date: 2026-10-30
sources:
  - resource: opencode://ses_e75961dc4ffe6vmPNosfnb0jMy
    title: Research fleet-wide Avahi replacement, inspect existing playbooks, and verify systemd 258–262 browsing and Debian forky dependencies
  - resource: /systemd-resolved-multicast.etc.pb
    title: Existing global and networkd multicast installation scripts
  - resource: /systemd-mdns.etc.pb
    title: Existing global-only resolved configuration
  - resource: /.design/opencode/service.md
    title: Earlier systemd-native publication design
  - resource: https://raw.githubusercontent.com/systemd/systemd/v258/src/shared/varlink-io.systemd.Resolve.c
    title: Released systemd 258 BrowseServices interface
  - resource: https://raw.githubusercontent.com/systemd/systemd/v262/src/shared/varlink-io.systemd.Resolve.c
    title: Released systemd 262 browsing interface
  - resource: https://deb.debian.org/debian/dists/forky/main/binary-amd64/Packages.xz
    title: Current forky package versions and dependency relationships
---

# Fleet mDNS migration research

## Findings and scope

**Use systemd-resolved for fleet hostname mDNS, but do not call that an
application-compatible replacement for Avahi.** There is also an important
correction to the research premise: **systemd 258 and 262 do support continuous
DNS-SD browsing through Varlink `io.systemd.Resolve.BrowseServices`.** Saying
resolved categorically cannot browse services is now out of date. Saying it
automatically supplies Avahi's application ecosystem is equally wrong.

This is research, not authorization to remove packages or change networking.
No playbooks or existing documents were edited. Package-index and upstream issue
observations are snapshots retrieved on 2026-10-30; no target-fleet runtime,
printer, or application integration was tested. Repository references below are
working-tree line coordinates, not immutable revision citations.

Three separate migration contracts are necessary:

1. Hostname resolution and advertising (`host.local`, IPv4/IPv6).
2. Service publication and browsing (PTR → SRV/TXT → address, add/remove events).
3. Each application's backend/API and discovery-dependent behavior.

## Current state inventory

### Complete literal avahi/mdns inventory

Before creating this document, `rg -ni 'avahi|mdns' --hidden` with VCS internals
excluded returned the following references. This includes hidden design files,
comments, and historical material, not just active declarations; ripgrep's normal
ignore rules remain in force. The new research document is excluded from its own
baseline. Line numbers in a comma-separated cell enumerate every matching line.

| File:line(s) | Meaning / assessment |
| --- | --- |
| `pulseaudio.src.pb:13` | Build dependency `libavahi-client-dev`; not evidence the zeroconf modules are loaded at runtime. |
| `input-leap.src.pb:18,19,20` | Warning about `avahi-dnsconfd`; Bonjour compatibility runtime and development packages. Warning is not established by current dependencies. |
| `samba4.src.pb:35,49` | Avahi build headers and explicit `--enable-avahi` via `ENABLE`. |
| `examples-private/pdebuild-cross.yaml:13,22` | Selects `AVAHI` and `AVAHI_X`. Must change deliberately if this example remains supported. |
| `examples-private/multistrap.yaml:23,24,25` | “systemd is an adequate avahi replacement” comment and disabled package sets; overbroad without the application qualifications below. |
| `vars/pkgs.yaml:111` | **BASE still contains `libnss-mdns`**, independent of whether `AVAHI` is selected. |
| `vars/pkgs.yaml:505,506,507,508,509,510,511` | `AVAHI`: autoipd, daemon, dnsconfd, utils; `AVAHI_X` has only commented `avahi-discover`, no active GUI tool. These are not one interchangeable capability. |
| `vars/pkgs.yaml:683` | Commented `python-avahi` in desktop packaging. |
| `vars/network.iana.yaml:124,171,204,221` | `node_mdns`, `llmdns`, `site_mdns`, `all_mdns` address data. Only `llmdns` explicitly pairs correct ordinary mDNS groups `ff02::fb` and `224.0.0.251` (`172–173`). Do not turn the other entries into firewall policy; `node_mdns`'s `ff01:fb` is not a valid IPv6 literal as written. |
| `systemd-resolved-multicast.etc.pb:12,16,31,46` | Global resolved snippet and networkd drop-ins / installer references. The spelling `MulticastDNS` itself does not match literal `mdns`. |
| `systemd-mdns.etc.pb:4,7,15` | Separate global-only predecessor, overlapping ownership. |
| `PLAN.md:112` | Historical generic `.dnssd` schema description. |
| `mkosi.src.pb:814` | Explicit future work: lean tiers skip `AVAHI`; systemd-native replacement not wired. |
| `files/apt-cacher-rs/client-install.sh:12` | mDNS hostname as one possible SSH transport name. |
| `files/apt-cacher-rs/config-30proxy.sh:11` | `workhorse.local` proxy example needs functioning hostname resolution. |
| `apt-cacher-rs.src.pb:264` | Same LAN proxy-name dependency in generated guidance. |
| `.design/config-mcp/draft1.gpt56t.md:87` | Historical `mdns.json` design artifact, not deployment. |
| `.design/opencode/service.md:6,38,121,246,247,256,265,463,494,539,541,546,560,565,659,711,727,728,775,792,852,854` | Prior OpenCode publication/discovery/security design, two existing playbook links, and Avahi alternatives. A useful related design, not proof that publication or browsing is deployed. |

### Related references not caught by that literal search

Expanded search for `dnssd|dns-sd|zeroconf|bonjour|cups` matters because those
identify additional discovery consumers and implementation scaffolding:

- `vars/pkgs.yaml:954`: commented `pulseaudio-module-zeroconf`, with a note about
  PipeWire's publisher. **PipeWire's module name does not imply independence
  from Avahi.** `vars/pkgs.yaml:1217` selects `kodi-eventclients-zeroconf`;
  `:1996` selects `pcp-zeroconf`. Treat these as follow-up dependency/runtime
  audits rather than assuming every “zeroconf” name uses Avahi or DNS-SD.
- `win-choco.pb:11`: Windows `bonjour`; fleet-wide does not mean Linux-only.
- `samba4.src.pb:27,44,47`: CUPS development dependency, comment, and enabled CUPS
  support. `java.panama.src.pb:15` also has `libcups2-dev`, a development
  dependency rather than proof of a printing deployment.
- `device-info.srv.pb:6`: empty `SYSTEMD_DNSSD` declaration, not a completed
  advertisement. `vars/systemd.yaml:13,18,57,58,138–141` contains generation
  gates and type metadata; `tasks/compfuzor/vars_systemd_unit.tasks:14–15`
  records a previous detection bug. `PLAN.md:51,59,87,112,164,166,251`,
  `sysd.md:100`, and `doc/user-service.glm.md:194,236,362,404` describe generic
  machinery. **The `dnssd` type currently maps to `system`, not the resolved
  configuration directory** (`vars/systemd.yaml:141`); do not assume generic
  system/user unit installation publishes records correctly.
- `mkosi.src.pb:40–69,74–109` selects BASE for all three tier package lists;
  console/desktop include PipeWire, desktop adds KDE. There is no explicit
  Avahi set in these lists, but BASE's NSS module remains and transitive
  dependencies/recommendations may still install the daemon. No claim of an
  Avahi-free desktop image is justified from these lists alone.
- `.design/opencode/service.md:249–265,492–565,710–728` is a close precedent for
  static publication and its lifecycle caveats. It needs the current browsing
  distinction, and its generic `.dnssd` installation assumption needs checking.

## Resolution versus discovery capability map

### Version-checked boundaries

| Capability | systemd-resolved status | Migration consequence |
| --- | --- | --- |
| Resolve another host's `host.local` A/AAAA and reverse records | Supported, with usable multicast link scope and global/per-link mDNS enabled. | Good fleet baseline. NSS integration is a separate requirement. |
| Respond for the local hostname / `hostname.local` | Full responder mode `MulticastDNS=yes`; `resolve` intentionally does not announce hosts/services. | No Avahi required for the host's ordinary mDNS name. Stable unique hostnames still matter. |
| Publish DNS-SD services | Static `.dnssd` files since v236; D-Bus `RegisterService` also exists. | A small SMB/OpenCode static service can be advertised natively; this is not automatic application integration. |
| Resolve a known DNS-SD service instance | `resolvectl service NAME TYPE DOMAIN`, `ResolveService` over IPC; SRV/TXT and address lookup. | Useful diagnostic/client primitive, not a service-listing API by itself. |
| Browse service instances with additions/removals | **Varlink `BrowseServices` in released v258 and v262**, absent from v256/v257 interface files checked. | Native browsing is real now, not only a speculative RFE. Requires an application/backend or diagnostic client using that API. |
| Avahi D-Bus ABI, `libavahi-client` ABI, Bonjour `DNSServiceBrowse` ABI | Not provided merely by installing resolved. | Existing Avahi/Bonjour-linked binaries do not transparently migrate. |
| `resolvectl monitor` | Local resolution-query/result stream (since v252). | Not a passive LAN sniffer or a replacement for `avahi-browse -a`. |
| IPv4LL address assignment / advertised DNS-server configuration / cross-link reflection | Not the job of enabling resolved mDNS. | Replacing `avahi-autoipd`, `avahi-dnsconfd`, or a configured reflector needs separate decisions. |

The [v258 resolvectl manual](https://www.freedesktop.org/software/systemd/man/258/resolvectl.html)
does not offer a browse verb; neither does the checked v262 `man/resolvectl.xml`.
In particular, `resolvectl service _ipp._tcp local` asks for SRV at that name,
not the PTR instance enumeration that `avahi-browse _ipp._tcp` performs.
A low-level PTR query can help inspect `_ipp._tcp.local`, but one response is
not a maintained browser, complete enumeration, or a backend replacement.

For a **262 diagnostic**, the source interface supports this subscription:

```sh
varlinkctl --more --timeout=infinity call \
  /run/systemd/resolve/io.systemd.Resolve \
  io.systemd.Resolve.BrowseServices \
  '{"domain":"local","type":"_ipp._tcp","ifindex":0}'
```

This is source-derived, not target-runtime-tested here. Check the installed
interface first with `varlinkctl introspect`. On older releases prefer a concrete
interface index: v260's NEWS explicitly calls out support for `ifindex=0` across
all mDNS interfaces. Process additions/removals and resolve the reported instances;
do not mistake the JSON stream for an existing KDE/CUPS application backend.

### Upstream direction and remaining gap

- [Avahi compatibility libraries issue #21669](https://github.com/systemd/systemd/issues/21669)
  remains open. Its request is exactly the missing “existing binaries keep
  working” layer, not evidence that one ships today.
- [D-Bus browsing PR #43478](https://github.com/systemd/systemd/pull/43478) is
  open at retrieval. It explicitly builds on existing Varlink browsing and
  mentions [librebonjour](https://gitlab.gnome.org/chergert/librebonjour) as a
  library abstracting resolved and Avahi. The library is a promising integration
  direction, not a verified forky package or drop-in `libavahi-client` replacement.
- [Browse-engine rework PR #42984](https://github.com/systemd/systemd/pull/42984)
  is open: duplicate queries, expiry handling, shared-instance goodbyes, and type
  enumeration are active correctness topics. [Conformance PR #43220](https://github.com/systemd/systemd/pull/43220)
  is also open. Shipping a BrowseServices method is not proof of Avahi-equivalent
  behavior for every printer/discovery workload.
- [Maintenance lifetime fix #43608](https://github.com/systemd/systemd/pull/43608)
  documents a concrete browsing lifetime bug. Check actual release/backport
  coverage before relying on a long-running browser, not just the method name.

**The DNS-SD gap is now compatibility, integration, and maturity—not total
absence of native browsing.** Older 25x systems without BrowseServices still have
an actual native continuous-browsing API gap as well.

## Debian forky packaging and tools

The [forky amd64 main package index](https://deb.debian.org/debian/dists/forky/main/binary-amd64/Packages.xz)
was downloaded and decompressed directly because packages.debian.org presented a
challenge page. Selected records observed:

| Package | Observed version / relationship | Recommendation |
| --- | --- | --- |
| `systemd-resolved` | `262-1`; depends on matching `systemd` and `libsystemd-shared`, D-Bus provider. | Resolver daemon and normal resolver tooling; explicitly install rather than assuming `systemd` alone includes it. |
| `libnss-resolve` | `262-1`; recommends `systemd-resolved`. | Explicitly include with resolver; configure/check the `hosts:` NSS path. |
| `libnss-mdns` | `0.15.1-5+b1`; recommends `avahi-daemon`. | Not a resolved client or discovery replacement. Remove/replace only as an explicit migration action. |
| `avahi-utils` | `0.8-18`; **depends on `avahi-daemon`**. | Do not put in an Avahi-free tools set. `avahi-browse` cannot talk to resolved instead. |
| `libavahi-compat-libdnssd1` | `0.8-18`; depends on Avahi client/common libraries, recommends `libnss-mdns`. | Bonjour API adapter to Avahi, not a standalone mDNS engine or resolved adapter. |
| `libavahi-client-dev` | `0.8-18`; depends on client/common development and D-Bus headers, not directly on daemon. | Build-time presence does not establish a running daemon, but removing a linked runtime library can break application loading. |
| `python3-zeroconf` | `0.151.5-2`; depends on Python and `python3-ifaddr`, no Avahi daemon dependency in record. | Optional independent browser/publisher library for deliberate tooling; not systemd-native or a transparent application replacement. |
| `cups-daemon`, `cups-ipp-utils` | `2.4.18-1`; depend on Avahi libraries, recommend daemon. | Direct IPP use can avoid daemon, but package recommendations can bring it back. |
| `cups-browsed` | `1.28.17-7+b3`; depends on Avahi libraries, CUPS, LDAP; recommends daemon. | DNS-SD discovery still needs its actual backend. LDAP/BrowsePoll are separately configured alternatives. |
| `libkf6dnssd6` | `6.30.0-1`; Qt D-Bus dependencies. | Absence of a hard Avahi dependency is not proof of resolved support: checked upstream KDE code uses `org.freedesktop.Avahi`. |
| `wsdd` | `2:0.8-5`; depends on Python 3. | Protocol-specific Windows discovery option. `wsdd2` was not present in this main/amd64 index snapshot. |

The [nss-mdns upstream README](https://github.com/avahi/nss-mdns#readme) says
Avahi is required and queries fail when it is unavailable. Replace BASE's
module *and* inspect `/etc/nsswitch.conf`; do not merely remove AVAHI selection.
Use the [nss-resolve documented ordering](https://www.freedesktop.org/software/systemd/man/258/nss-resolve.html):
`resolve [!UNAVAIL=return]` early, after `mymachines` where present, with `dns`
fallback later. Preserve other fleet-specific NSS providers. Eliminate stale
`mdns*_minimal [NOTFOUND=return]` interception on the resolved path.

Also check `/etc/resolv.conf`: NSS consumers can use `libnss-resolve`; clients
using a DNS stub should use resolved's full `127.0.0.53` path, not just an
upstream-server file. `127.0.0.54` proxy mode does not provide mDNS. Changing this
file must preserve DHCP/VPN/split-DNS integration and be a deliberate action.

There is no benefit in an undifferentiated “dns-sd compatibility” package choice:
Apple's standalone mDNSResponder is a separate daemon; Avahi's `dns_sd.h`
compatibility library targets Avahi. Neither becomes resolved-native by removing
`avahi-daemon`. A custom Varlink browser is a viable native tool, but must be
designed, packaged, and tested as such.

## Per-consumer alternatives and losses

| Consumer | Cost of removing the daemon without application changes | Defensible alternative |
| --- | --- | --- |
| PulseAudio source build | Zeroconf publish/discover and RAOP automatic discovery stop working when used; local audio does not inherently require them. Build headers alone do not tell us which modules users load. | Explicit native TCP/tunnel endpoints and access controls; disable/omit unused discovery modules deliberately. Static `.dnssd` can publish a fixed endpoint but cannot represent dynamic sinks, sources, session metadata, and automatic tunnel loading without extra integration. A native browser backend would be new application work. |
| PipeWire / `pipewire-pulse` | Switching audio servers alone is not a cure: inspected `src/modules/zeroconf-utils/zeroconf.c` uses `avahi_client_new`, Avahi service browser and publication APIs; zeroconf/RAOP features depend on it. | Explicit `libpipewire-module-pulse-tunnel` / configured network endpoints; assess a future backend abstraction rather than claiming the existing publisher is resolved-native. |
| Samba server | Loses automatic Bonjour SMB publication and any Avahi-driven richer records; direct SMB shares, winbind identity mapping, Kerberos/AD DNS are separate and need not break. | Native `.dnssd` `_smb._tcp` port 445 for LAN Bonjour clients, carefully matching extra `_device-info` / Time Machine `_adisk` metadata where needed. `wsdd` for Windows Network visibility. Direct `smb://host/share`, DNS/AD, and existing authentication remain independent. |
| Input Leap GUI | Automatic peer browse/register using Bonjour API ceases with the Avahi compatibility library's daemon absent. Keyboard/mouse transport is not intrinsically mDNS. | Configure server hostname/address, screen names/layout and trust explicitly. A `.dnssd` advertiser alone does not supply the GUI's browser or dynamic registration; a different backend/compatibility layer requires implementation. |
| Printing: CUPS, KDE, remote printers | Automatic DNS-SD discovery, temporary/discovered queues, shared-printer publication, and some driverless/USB-IP advertisement workflows can disappear. Existing `dnssd://` queue URIs deserve special attention. | Configure direct `ipp://` or `ipps://` URIs with `lpadmin -m everywhere`; host may resolve with resolved. This preserves driverless printing, **not automatic discovery**. Configure known CUPS-server polling or LDAP directory browsing if needed. |
| KDE DNS-SD browsing | Existing Avahi D-Bus backend cannot be satisfied by enabling resolved alone. Not every KDE discovery feature uses this backend; WSD and UPnP are separate. | Explicit destinations, protocol-specific browsers, or a verified resolved-capable KDE backend; no such migration was established here. |
| Apt cacher LAN name | `workhorse.local` stops working if NSS or link policy is incomplete, even if `resolvectl` itself succeeds. | Proper resolved NSS/stub integration; alternatively a stable unicast DNS name for cross-subnet use. |
| `avahi-autoipd` | Loss of IPv4 link-local address assignment, if a host actually relies on it. | networkd `LinkLocalAddressing=ipv4` or `yes` under an explicit addressing policy; not `MulticastDNS=yes`. |
| `avahi-dnsconfd` | Loss of consumption/configuration of DNS servers advertised through Avahi, if used. | DHCP/static DNS/network-manager configuration, decided independently of mDNS host lookup. |

Evidence for the application boundaries:

- [PulseAudio module definitions](https://github.com/pulseaudio/pulseaudio/blob/master/src/modules/meson.build)
  gate zeroconf and RAOP discovery on Avahi. No runtime module inventory was available.
- [Input Leap ZeroconfService](https://github.com/input-leap/input-leap/blob/master/src/gui/src/ZeroconfService.cpp)
  includes `dns_sd.h`, defines peer service types and dynamic registration;
  [ZeroconfBrowser](https://github.com/input-leap/input-leap/blob/master/src/gui/src/ZeroconfBrowser.cpp)
  calls `DNSServiceBrowse`. Its [CMake configuration](https://github.com/input-leap/input-leap/blob/master/CMakeLists.txt)
  explicitly searches `avahi-compat-libdns_sd` on Linux. Current package records
  do **not** substantiate the playbook's claim that these packages inherently
  install/start `avahi-dnsconfd`; verify an actual apt transaction before repeating it.
- [KDE service-type browser](https://github.com/KDE/kdnssd/blob/master/src/avahi-servicetypebrowser.cpp)
  explicitly creates `org.freedesktop.Avahi` proxies.
- [wsdd README](https://github.com/christgau/wsdd#readme) distinguishes SMB
  connectivity from Windows listing, and documents optional client discovery.
  WSD is **not** a winbind replacement, DNS-SD replacement for macOS, or an SMB
  authentication service. It needs trusted-link UDP 3702 and TCP 5357 policy,
  separate from UDP 5353 and SMB TCP 445. Do not re-enable SMB1 for browsing.
- [CUPS lpadmin manual](https://www.cups.org/doc/man-lpadmin.html) gives
  `lpadmin -p myprinter -E -v ipp://myprinter.local/ipp/print -m everywhere`.
  [cups-browsed 1.28.17 configuration](https://github.com/OpenPrinting/cups-filters/blob/1.28.17/utils/cups-browsed.conf.in)
  documents `BrowsePoll`, LDAP settings and separately selectable DNSSD/CUPS/LDAP
  protocols. Installing cups-browsed alone is not a daemon-free DNS-SD solution;
  LDAP only helps where a printer directory actually exists.

## Proposed playbook and package-set shape

### Critical review of the current multicast playbook

`systemd-resolved-multicast.etc.pb` has the right two-layer idea but is not a
fleet migration implementation:

1. `ENV` is a list (`8–10`), while the current validation explicitly requires a
   mapping/boolean and directs name lists to `ENV_LIST`
   (`tasks/compfuzor/vars_env.tasks:19,28–35`). This is a concrete stale-interface
   problem, not just missing polish.
2. No resolver/NSS packages, service enablement, NSS/stub handling or health checks.
3. `IFACES` matches **`.network` basenames**, not actual interface names (`49–60`).
   Empty selection means every matching file, an unsafe default for mixed-trust
   fleet interfaces. `IFACE_ALL` chooses whether to turn on the device multicast
   flag; despite its name, it does not choose all interfaces.
4. It scans only `/etc/systemd/network/*.network`, missing active files in `/run`
   (generators/netplan) and `/usr/lib`. Networkd uses the first matching main
   `.network` file; adding a new earlier main file just to enable mDNS can steal
   the link's DHCP/addressing configuration. Prefer a drop-in for the actual
   owning file or integrate its source declaration.
5. It does not cover NetworkManager-managed desktops or links configured by
   another manager. For those, set persistent per-connection mDNS through the
   manager's resolved integration; `resolvectl mdns IFACE yes` alone is transient.
6. It installs symlinks only: no networkd reload/reconfigure or resolved reload,
   no firewall integration, and no explicit transition away from the overlapping
   `systemd-mdns.etc.pb` ownership. Its scripts are not marked `run: true` here;
   do not equate emitting them with applying the policy.
7. `.dnssd` output has its own deployment directory and service lifecycle;
   generic service-manager installation is not enough. No printer/audio/browser
   backend work is supplied by this playbook.

### V2 declaration and artifact contract

Keep the existing fleet-facing name or deliberately consolidate it with
`systemd-mdns`; **one owner** should generate the global policy. The `.etc.pb`
deployment root stays type-derived under `/etc/opt`, with `etc/`, `bin/` and
`env` as usual. Proposed declarations, not implemented here:

- `MDNS_MODE: yes|resolve|no` global ceiling; explicit per-link mode mapping and
  network-manager ownership. Default to no selected trusted links, not all links.
- `NETWORK_FILES`/equivalent explicitly names known active `.network` owners;
  do not overload a variable called `IFACES` to mean config-file globs.
- `ENV` mapping for exported values; `ENV_LIST` only for explicitly named
  existing variables. Serialize structured link declarations deliberately.
- `ETC_FILES` emits `80-compfuzor-mdns.conf`, selected networkd drop-ins and
  optional service records. Emit no executable strings from unquoted interfaces.
- Separate generation, privileged installation, network application and status
  `BINS`, using current bypass/run conventions. Installing packages, applying
  network changes, modifying NSS and retiring Avahi are distinct operations.
  Respect `PKGS_BYPASS`, `BINS_BYPASS`, `BINS_RUN_BYPASS`, filesystem/link gates
  and service install/thunk gates where those subsystems are used. This is a
  system policy: `USERMODE` must not silently pretend it can install system mDNS.

Example generated policy on an approved networkd LAN:

```ini
# /etc/systemd/resolved.conf.d/80-compfuzor-mdns.conf
[Resolve]
MulticastDNS=yes
# LLMNR=no is a separate operator decision, not a requirement for mDNS.
```

```ini
# /etc/systemd/network/20-lan.network.d/80-compfuzor-mdns.conf
[Network]
MulticastDNS=yes

[Link]
Multicast=yes
```

`Multicast=yes` enables the device flag, not receive-all `AllMulticast=yes`.
Only set it where needed/owned; the important point is a multicast-capable link.
Explicitly set `MulticastDNS=no` for untrusted links in their owning manager.
Both global and per-link settings constrain operation. Use `resolve` where
querying is wanted but announcing the host/services is not. Do not add
`Domains=local`/`~local`: that routes `.local` to unicast DNS rather than fixing
mDNS. Full responder mode uses the machine hostname; assigning a unique static
hostname belongs to host identity policy, not a new per-link advertising name.

After installation, reload/reconfigure only owned networkd links and reload
resolved on versions supporting it (v256+); use a controlled restart on older
versions. **`systemctl daemon-reload` alone does not reload resolved/networkd
configuration.** Avoid restarting all host networking across an SSH fleet.

If static publication is selected, install into `/etc/systemd/dnssd/`, not
`/etc/systemd/system/` or a user unit directory. `.dnssd` is resolved
configuration, not something to `systemctl enable`. Example:

```ini
# /etc/systemd/dnssd/smb.dnssd
[Service]
Name=%H
Type=_smb._tcp
Port=445
```

This advertises the service while the record is installed, regardless of whether
SMB is healthy. Publication lifecycle must follow the service when stale
advertisements are unacceptable. Dynamic D-Bus registration is another option,
but v262 now correctly removes registrations when their client's bus connection
closes: a one-shot `busctl` register command is not a persistent publisher.
Subtypes are supported since v256; dynamic audio/printer metadata needs more
than this static example.

### Firewall and network boundary

Permit required UDP 5353 query/response traffic only on approved LAN interfaces,
for IPv4 `224.0.0.251` and IPv6 `ff02::fb`, with reply policy appropriate to
multicast and legitimate unicast responses. Do not assume conntrack treats
multicast request/unicast answer pairs as ordinary established flows. Preserve
IGMP/MLD and necessary IPv6 control traffic; consider bridge/switch multicast
snooping and Wi-Fi isolation when debugging. Ordinary mDNS is link-local, not a
cross-VLAN directory; do not add reflectors or tunnel-wide forwarding implicitly.

mDNS data is unauthenticated and discovery metadata is public to its link.
Opening 5353 does not open IPP/SMB/audio application ports or provide their
authentication. Do not publish tokens, private paths, or trust decisions in TXT.
Do not run two uncoordinated publishers of the same host/service as an assumed
safe transition plan; test coexistence or choose one publishing owner per role.

### Package-set split

Suggested explicit sets, using only package names verified above unless noted:

- **`MDNS_RESOLVED`**: `systemd-resolved`, `libnss-resolve`. `libnss-myhostname`
  is an optional local-name fallback suggested by resolved packaging, not a LAN
  discovery engine. Install/configure this baseline for ordinary fleet hosts as
  well as mkosi images; do not leave it embedded only in tier logic.
- **`MDNS_TOOLS`**: `systemd` tooling (`varlinkctl`) plus `systemd-resolved`
  (`resolvectl`); optional `tcpdump` for packet-level diagnosis (diagnostic
  package name not checked in the selected index subset). Avoid a duplicate
  `resolvectl` package name, `avahi-utils`, and `libnss-mdns` here. A real native
  browser CLI would be a separate maintained artifact; raw Varlink is a first
  diagnostic, not a polished fleet browser.
- **`MDNS_PYTHON_TOOLS`**, optional: `python3-zeroconf` plus an intentionally
  maintained script. Explicitly label this independent implementation, not
  systemd-native. Not required just to resolve `.local` names.
- **`SMB_DISCOVERY_WSD`**: `wsdd`, only for hosts needing WSD; no `winbind`
  dependency implied. Separate publishing policy for Bonjour/macOS clients.
- **Printing role**, not a universal mDNS tools set: CUPS direct-IPP utilities
  and explicit queues; add cups-browsed only if its configured discovery/polling
  behavior is actually wanted. Audit apt recommendations per role.
- A temporary **Avahi application compatibility exception** may retain daemon
  and necessary libraries where automatic discovery is non-negotiable. Name it
  honestly rather than hiding it in `AVAHI_X` or claiming resolved replaced it.

Retiring `AVAHI` must separate its four services/tools and BASE's NSS module.
Do not automatically purge/reconcile packages or erase existing configuration.
Audit dependency/recommendation closure on each role/architecture and source
build before a deliberate retirement action; desktop meta-packages and printing
recommendations can reintroduce the daemon.

### Acceptance checks before fleet rollout

1. Record actual installed versions, active network manager and `.network`
   owner, global/per-link policy, NSS hosts line and resolv.conf target.
2. From **another machine**, resolve the migrated hostname over IPv4 and IPv6;
   test `getent ahosts peer.local` as well as `resolvectl -p mdns query peer.local`.
   Local synthetic self-resolution is not an advertising test.
3. Browse `_smb._tcp` / `_ipp._tcp` using a separately validated browser; resolve
   SRV/TXT and addresses, then connect to the real service. Test expiry, goodbye,
   service restart and link disappearance, not only first discovery.
4. Test printer queue creation/printing, Input Leap explicit peers, audio tunnels
   or discovery, KDE views, Windows WSD, macOS Bonjour as required by that role.
5. Confirm no mDNS response/publication on forbidden links; test firewall,
   VPN/split DNS and unicast DNS still work. Reboot and confirm persistence.
6. Simulate package operations with the chosen recommendations policy and
   inspect daemon/socket activation. Stop/remove Avahi only after the role's
   replacement contract passes, with a specific rollback plan.

## Open operator decisions

1. Is the requirement **no Avahi daemon**, no Avahi libraries, or no loss of
   automatic discovery? These are different projects. Which roles may use a
   compatibility exception versus explicit endpoints?
2. What is the minimum systemd version across the fleet? Use 258+ for the native
   BrowseServices API, and verify current bugfix/backport coverage; 262 is the
   retrieved forky version, not proof every host has it.
3. Which physical/VLAN links are trusted, which managers own them, and which
   hosts should announce versus resolve only? Do any hosts need IPv4LL,
   dnsconfd behavior, or an existing Avahi reflector preserved?
4. Are automatic printers, KDE DNS-SD, Input Leap discovery, PulseAudio/RAOP,
   and Mac SMB/Time Machine discovery required? Direct IPP/WSD/static records
   are valuable alternatives but do not preserve all of those experiences.
5. Should the next slice be a native host-resolution baseline, then role-by-role
   migration, or a larger application-backend effort? Recommended: baseline
   first, explicit exceptions, and independently accepted role migrations.
6. Consolidate the two existing mDNS playbooks under which name? Repair generic
   `.dnssd` directory/lifecycle handling before reusing it, or initially install
   resolved-owned files directly through this role's ETC_FILES/BINS contract?

## Sources and connected work

- Existing Compfuzor deployment: [multicast playbook](/systemd-resolved-multicast.etc.pb),
  [global predecessor](/systemd-mdns.etc.pb), [package sets](/vars/pkgs.yaml),
  [mkosi tiers](/mkosi.src.pb), [environment validation](/tasks/compfuzor/vars_env.tasks).
- [OpenCode service design](/.design/opencode/service.md): existing native
  publication motivation and static-record lifecycle caveats; this research
  adds current browsing/API and installation-directory constraints. Reciprocal
  edits are intentionally deferred because this commission permits one new file.
- [resolved.conf v258](https://www.freedesktop.org/software/systemd/man/258/resolved.conf.html),
  [networkd v258 source manual](https://github.com/systemd/systemd/blob/v258/man/systemd.network.xml),
  [resolved service manual](https://www.freedesktop.org/software/systemd/man/latest/systemd-resolved.service.html),
  [DNS-SD manual](https://www.freedesktop.org/software/systemd/man/latest/systemd.dnssd.html):
  global/per-link gates, modes, hostname/stub behavior, UDP 5353 and file format.
- [v258 Varlink interface](https://github.com/systemd/systemd/blob/v258/src/shared/varlink-io.systemd.Resolve.c),
  [v258 handler](https://github.com/systemd/systemd/blob/v258/src/resolve/resolved-varlink.c),
  [v262 interface](https://github.com/systemd/systemd/blob/v262/src/shared/varlink-io.systemd.Resolve.c),
  [v262 NEWS](https://github.com/systemd/systemd/blob/v262/NEWS):
  release-bound evidence for browsing and registration lifetime. v256/v257
  corresponding interfaces were also checked for absence of BrowseServices.
- [Local PipeWire zeroconf implementation](file:///home/rektide/archive/pipewire/pipewire/src/modules/zeroconf-utils/zeroconf.c):
  inspected archived source, not an attestation of the installed fleet binary.
  The systemd archive's manuals were used for orientation; version claims above
  were verified against remote release tags, not inferred from that checkout.
- Other consumer and package sources are linked at their claims above. No
  deployment, compatibility shim, package purge, or network change was performed.
