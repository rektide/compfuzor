---
type: Experiment
title: Observe the default and explicitly bound TCP source from the lab peer
description: Use the same testnet to compare the peer's actual TCP observations for an unbound socket and a socket explicitly bound to a lower-ranked address.
resource: /doc/ipvlan-testnet/peer-source.md
status: proposed
generated: { by: 'model:openai/gpt-6.2-astra', at: 2026-11-24 }
sources:
  - resource: 'opencode://ses_df4865193ffeb0LIiWP8E8PMRy'
    title: Test the host egress selection seen by a real TCP peer
  - resource: /examples/ipvlan-testnet/observe-source.ts
    title: Node TypeScript source observer with a bounded listener and client
---

# Observe two TCP sources

Use this **after approval** with a running [IPvlan testnet](README.md). It
checks an application-level consequence of the route ranking: an unbound
connection should come from the lowest-metric address, but a socket bound
to a service alias can still reach the *same* peer using that alias. The
server reports the address from the accepted TCP socket, independently of
what the client thinks its address is. No NFS service is involved.

From the checkout, before entering either role, capture the host namespace
with `outer=$(readlink /proc/self/ns/net)`. Pass that original string through
unchanged; the fixture refuses to open a socket in that namespace. Use the
absolute path to [`observe-source.ts`](/examples/ipvlan-testnet/observe-source.ts)
in the following commands (`fixture=$PWD/examples/ipvlan-testnet/observe-source.ts`).

In the **peer** role, using its bench address as `peer`:

```sh
node "$fixture" serve --outer "$outer" --peer "$peer" --count 2
```

When it prints `ready`, use the **client** role for both probes (`best` is
the address on the lowest-metric interface; `alias` is a different assigned
address with a higher metric):

```sh
node "$fixture" probe --outer "$outer" --peer "$peer" --expect "$best"
node "$fixture" probe --outer "$outer" --peer "$peer" --bind "$alias" --expect "$alias"
```

Each probe prints what the peer saw or exits nonzero. The peer exits after
the second connection, or after 30 seconds if you abandon the experiment.
Use Ctrl-C in the peer terminal to end it early. Neither probe reconfigures
any interface. No run of this fixture is claimed by the initial staged review.
