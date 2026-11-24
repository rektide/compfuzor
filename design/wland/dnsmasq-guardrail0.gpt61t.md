---
type: Evidence
title: WLANd dnsmasq parser guardrail
description: Check-only parser evidence for a pinned simulated WLANd fixture.
resource: /design/wland/dnsmasq-guardrail0.gpt61t.md
status: draft
generated: {by: 'model:openai/gpt-6.1-terra#high', at: 2026-11-24}
updated: {by: 'model:openai/gpt-6.1-terra#high', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df4370a86ffe9lzS4gkL4y3PFq'
    title: Implement and correct the parser guardrail after serial review
  - resource: /doc/wland/README.md
    title: Pinned build and simulated fixture context
  - resource: /tests/wland/dnsmasq-check.py
    title: Check-only guardrail
---

# WLANd dnsmasq parser guardrail

The positive fixture records the `phase1-valid.json` simulated render from
WLANd commit `f43c170ee26ea711f89b816226985210b5c710a4`. It is a snapshot,
not an automatic proof that later renderer changes remain compatible. Supply a
trusted simulated `dnsmasq.conf` as the optional argument to check actual output.
`--test` is not a sandbox: configuration may include other files or scripts.
The intentionally unknown option must produce both config-error exit 1 and the
`bad option` diagnostic, not merely a failure. The script sets `LC_ALL=C` for
dnsmasq so the diagnostic is stable. The script returns 77 when
dnsmasq is absent from `PATH`, 1 for a failed check, and 0 on success.

On 2026-11-24, with the preinstalled `/usr/sbin/dnsmasq` 2.91test9, from the
repository root (the scratch path is local evidence, not a portable location):

```bash
python3 tests/wland/dnsmasq-check.py /home/rektide/.cache/opencode/tmp/wland.0Ve1o3/state/active/rendered/dnsmasq.conf
cmp tests/wland/dnsmasq-fixture.conf /home/rektide/.cache/opencode/tmp/wland.0Ve1o3/state/active/rendered/dnsmasq.conf
env PATH=/nonexistent /usr/bin/python3 tests/wland/dnsmasq-check.py
python3 tests/wland/dnsmasq-check.py /nonexistent/dnsmasq.conf
env PATH="$PWD/.test-agent/wland-dnsmasq-wrong-exit" /usr/bin/python3 tests/wland/dnsmasq-check.py
```

The first command passed the snapshot and actual render and observed the
negative's `bad option` rejection; `cmp` succeeded. The missing-tool command
printed `SKIP` and returned 77; the missing-candidate command reported failure
and returned 1, not a false pass. After the serial-review correction, the first
and missing-tool commands were rerun with the same results. The last command
uses an isolated scratch stub that returns 0 for the positive and prints `bad
option` with exit 3 for the negative; the guardrail rejected it and returned 1.
The existing scratch checkout's `git rev-parse HEAD` reported the pin above.

The check invokes dnsmasq only with `--test` and an explicit `--conf-file`;
it starts no listener and makes no service-state changes. The expected negative
sent diagnostics to `/dev/log` on 2.91test9, so diagnostics may be logged.
No install, sudo, private configuration, or live network change was made.
The stub and its explanation remain in ignored project scratch. Parser acceptance
is not evidence of working DHCP, DNS, interface binding, or service activation.
