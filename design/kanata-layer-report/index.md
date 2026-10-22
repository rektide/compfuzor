# Kanata file-based layer status and control

- [Layer-report implementation](/design/kanata-layer-report/implementation0.glm53m.md): isolated, built source variant with opt-in atomic JSON snapshots, engine tests, and no live installation.
- [Re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md): operator intent, current host ownership, private TCP status, and the independent BlueTurn gesture/output-layer proposal.

Runtime layer reporting/control is Kanata source work, not Compfuzor CONFIG
assembly. A registered config fragment determines which layers exist; runtime
selection determines which are active. Do not rebuild/reload the keymap merely
to interpret an external desired-state file.

Parent review (opencode://ses_e9af7a661ffeaagXzuUaJeP4IM): the initial source
variant is a verified prototype, **not promoted for live input**. Before adoption,
move runtime report writes/fsync off the remapping critical path; verify updates
when the default layer changes under an unchanged held overlay (the snapshot
contains both fields, but the initial hook only watches current-layer index);
and make an explicitly requested unsupported stdin/report combination fail
clearly rather than silently dropping reporting. These are distinct from the
already-passing pure correctness tests. Preserve the initial source checkpoint
and make any correction a separate change.
