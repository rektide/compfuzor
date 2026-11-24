---
type: Reference
title: WLANd dependency and integration map
description: What Compfuzor already covers for WLANd, what was verified, and what must land upstream or wait for a host deployment decision.
resource: /doc/wland/ecosystem.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
updated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
sources:
  - {resource: 'opencode://ses_df43fa544ffehzXC9klK06a73k', title: Sequence the implementation and reviews and maintain the dependency map}
  - {resource: 'opencode://ses_df43f7bc6ffel5klhm5MJaioCp', title: Build and run the pinned WLANd playbook and identify integration dependencies}
  - {resource: 'opencode://ses_df43f568cffe6tc6rDBhQ3UxE4', title: Serial review of the build and dependency implementations}
  - {resource: 'opencode://ses_df4370a86ffe9lzS4gkL4y3PFq', title: Implement and verify the optional dnsmasq parser guardrail}
  - {resource: /doc/wland/README.md, title: WLANd build and fixture verification record}
---

# WLANd dependency and integration map

This map starts from [the pinned WLANd build](README.md), not from a list of
packages that might belong on a router. The pinned CLI builds and runs without
the router backends. Its simulated transaction can materialize candidate files
but it refuses to make real network changes.

| Dependency | Role | Evidence and disposition |
| --- | --- | --- |
| Git, Cargo/Rust, native toolchain and locked crates | Build | Existing Compfuzor source and Rust lanes: render the checkout and scripts, then explicitly build and copy the binary. Verified on localhost; no extra playbook. |
| D-Bus and Linux networking (`rtnetlink`, `nl80211`, `ip`, read-only `systemctl`) | Runtime observation | Private D-Bus tested with fake radio data. Python/pytest and `dbus-daemon` support the smoke harness, not the compilation. System-bus policy and live hardware access are separate and unverified. |
| dnsmasq | Candidate validation; eventual DNS/DHCP | The optional [parser guardrail](/design/wland/dnsmasq-guardrail0.gpt61t.md) passed on the pinned fixture and actual simulated output, rejected a bad option, and distinguishes missing tooling. On Debian `dnsmasq-base` supplies the binary; a standalone service is not a build dependency. |
| nftables | Candidate validation; eventual firewall and NAT | Pinned artifact fails in a clean namespace because it flushes tables that do not exist. First install, repeat apply, coexistence, and rollback need distinct evidence; a passing `nft --check` is not proof of traffic behavior. |
| hostapd and a suitable AP radio | Eventual Wi-Fi service | The Wi-Fi candidate was rendered with `0600` permissions. [The existing service playbook](/hostapd.srv.pb) is not a WLANd adapter. No AP, bridge, or live Wi-Fi behavior tested. |

No resolver, firewall service, Wi-Fi service, system-bus policy, or kernel
network setting is enabled by this work. Keep candidate validation and host
activation separate. Reuse distro tools rather than create source builds unless
a concrete unmet version or feature requirement appears.

The parser check certifies only syntax for trusted, simulated output. On a
WLANd pin bump, rerender and compare the positive snapshot rather than relying
on cached fixture success. If Compfuzor later owns a dnsmasq config, validate
that candidate with the existing `CONFIGS.validate` hook; don't copy the
WLANd fixture or optional skip policy into a production activation path.

## Sequencing

Start with the WLANd lead revision (`lmntlzspwsvq`), then review its
implementation and evidence. Select no more than two dependencies for a wave;
review the completed implementations in sequence with the same reviewer before
expanding scope. Record specifically what ran and what remains blocked at each
join.
