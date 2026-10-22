# Kanata file-based layer status and control

- [Layer-report implementation](/design/kanata-layer-report/implementation0.glm53m.md): isolated, built source variant with opt-in atomic JSON snapshots, engine tests, and no live installation.
- [Initial file-control proposal](/design/kanata-layer-report/file-control0.glm53m.md): input-mode and ownership inquiry; its queued-batch atomicity claim is superseded by the independent review below.
- [Independent file-control review](/design/kanata-layer-report/file-control-review0.glm53m.md): reproduced intermediate-stack observability, physical-priority limits of queued virtual keys, default transparency behavior, and off-thread watcher requirements.
- [Modular layer-control commission](/design/kanata-layer-control/brief0.gpt61s.md): subsequent human choices and the Astra High design / conditional Sol XHigh implementation boundary.
- [Re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md): operator intent, current host ownership, private TCP status, and the independent BlueTurn gesture/output-layer proposal.

Runtime layer reporting/control is Kanata source work, not Compfuzor CONFIG
assembly. A registered config fragment determines which layers exist; runtime
selection determines which are active. Do not rebuild/reload the keymap merely
to interpret an external desired-state file.

Parent review (opencode://ses_e9af7a661ffeaagXzuUaJeP4IM) identified synchronous
runtime report I/O, stale default-layer information under an unchanged overlay,
and the silently ignored stdin/report combination. These were corrected in the
separate source commit `unyuwxol` / `d9fc902bfb66`: bounded latest-state writer,
complete active/default observation, and early CLI rejection. Focused nextest
coverage and 248 simulated-engine regressions passed. The preserved source
checkpoints remain available; **no source variant is promoted for live input**.

The original file-control design remains inquiry, not accepted architecture.
One lock around queued virtual-key events does not make an atomic replacement;
stat/read work on the remapping thread does not become nonblocking just because
it runs outside the mutex. The modular-control design must account for both.
