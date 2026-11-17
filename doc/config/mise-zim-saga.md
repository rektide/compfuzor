---
type: CaseStory
title: The Mise and Zim saga — from a working v2 to a disputed promotion
description: The November 5–6 account of what the operator wanted to promote, what ran on nanomachine, and where the promotion departed from that evidence. Chapters 1–3 drafted.
resource: /doc/config/mise-zim-saga.md
status: draft
generated: {at: '2026-11-06', by: 'model:openai/gpt-6.2-astra'}
sources:
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: The operator's requests, live shell observations, decisions, and reconstruction of chapters 1–3 from the session record
  - resource: /design/compfuzor-runtime/composition-problem0.gpt6a.md
    title: The September brief on independently contributed operations, discovery and control over execution
  - resource: opencode://ses_e53a4250affe0e7PPySpfXXElb
    title: Sol's independent source review of activation, import, and the limits of structural status
  - resource: /doc/config/zimtest-rehearsal.md
    title: Earlier isolated-account evidence for Mise2 config selection
  - resource: /doc/debian-baseline.md
    title: Terra's package baseline and the nanomachine apt simulation
  - resource: /doc/debian-permissions.md
    title: The five deployment roots and bounded Debian staff-group permission changes
  - resource: /doc/config/gen2-cutover.md
    title: Host-specific activation and verification record through promotion preparation
  - resource: /doc/config/contributor-trials.md
    title: Git, pnpm and Atuin trial evidence on nanomachine
  - resource: opencode://ses_e51416895ffen14P5TPyt5lkOg
    title: G's account of the six source commits and their verification boundary
---

# The Mise and Zim saga: from a working v2 to a disputed promotion

“but it's live, somewhere now. this has been the desire.” After a long effort to build a new shell setup, the operator wanted to know whether it was ready to become the everyday one. There was a machine where we could begin answering that question by opening a shell: nanomachine. After the live trials there, the operator said, “do the promotion.”

That instruction is the turning point. The assistant asked G to preserve a design choice from the old playbook and change shared machinery alongside the move to ordinary names. By the time the operator learned the scope, they had to ask what system they even had. At the close of the episode, nanomachine still ran the verified v2, workhorse still ran its earlier setup, and the six promotion commits existed only in source.

## Proposed chapters

1. **What v2 was for.** Start with the everyday experience the operator had worked toward: opening a shell with the right tools, without making shell startup do installation work. Place the broader runtime ambition alongside that concrete goal.
2. **“It's live, somewhere now.”** Compare workhorse with nanomachine. Follow the surprise that Zim2 really was serving shells while Mise was quietly reading its old config, and how the live evidence and Sol's independent review corrected the initial assessment.
3. **Making full gen2 real.** The operator chose to finish the explicit installation first. A stale Node pin nearly changed the working toolset; a before-and-after comparison caught it. The install, Debian baseline and status checks established what was actually working, including how much of the new runtime had shipped.
4. **Earning the decision to promote.** Git tested whether contributions survived reinstall. pnpm tested whether tool selections and command paths survived a fresh shell and a directory change. Atuin tested whether shell history could initialize once per shell, including in a child shell. This was the version the operator had seen work.
5. **What “do the promotion” became.** Put the operator's request beside the instructions the assistant actually gave G. Trace the six commits: which parts carried v2 forward, why the old playbook's way of grouping two configuration recipes was retained, and how new path handling, removal of the numbered source files and changes to provisioning entered the job.
6. **What we had when we stopped.** Account separately for the two running hosts and the disputed checkout. Explain why passing source tests could not transfer nanomachine's live verification to the combined design, and what it cost the operator to have to reconstruct that distinction. Leave the architectural questions open where the conversation left them.

## 1. What v2 was for

Opening a terminal and running `node` sounds like a small test. For this operator it crossed three systems. Mise chose the version of Node. Zim loaded the Zsh module that put that version within reach. Compfuzor took the playbooks describing those pieces and produced the files and installers on the machine. If any one of them quietly used an old setting, `node` could print a perfectly plausible version. For day-to-day work that might be good enough. For deciding whether to switch setups, it mattered *how* that executable got there.

The earlier setup already knew that a terminal and a script need different things. Zsh reads `.zshenv` in both; an interactive shell also reads `.zshrc` for things like the prompt, key bindings and completion. The Mise module could give a terminal full activation, including hooks for changing projects, and give a script just the shims that forward commands to the selected tools. V2 kept that division. One important change concerned something less visible: who had to do work when the shell configuration changed.

Under the older loader, if the assembled configuration was newer than Zim's generated `init.zsh`, opening a shell could invoke the Zim controller to rebuild it. Under v2, the installer built the initialization files ahead of time. A new shell sourced the prepared files. If one was stale, it warned and used the previous build; if it was missing, the shell could still open, though the affected tools or modules might be absent. This was a trade: deleting a cache now called for a deliberate repair, but opening a terminal was no longer also a maintenance operation.

The `2` names made this change testable on an account that already had a working shell. Zim2 had separate configuration, loaders and caches. Mise2 had a separate place to declare **which versions to use**, while sharing the installed tools themselves. Nothing required downloading another copy of Node just to test whether a fresh shell selected it correctly. The repository history shows the steps separately: the numbered, catalog-driven variants appeared on September 14 (`ab2b00c6`); their user state was separated (`94fa4aaa`); the no-rebuild startup policy followed (`899a58e6`).

There was a larger question here, too. The [runtime design brief](/design/compfuzor-runtime/composition-problem0.gpt6a.md) asked how independently written pieces could contribute work, how an operator could see what would run, and how to keep preparation separate from activation. The shell gave that ambition a practical test: could a tool deployment supply one piece of the shell environment, could the account choose to install it, and could anyone tell whether that choice took effect? By November the question was worth asking of an actual machine.

## 2. “It's live, somewhere now.”

On November 5 the operator asked for two kinds of evidence: compare workhorse with nanomachine over SSH, then ask Sol for a second opinion without first giving it the findings. Looking in `/opt` on workhorse illustrated why the live comparison mattered. Both pairs of deployments were there. But the blocks in the account's `.zshenv` and `.zshrc` still loaded `zim-main`, and Bash still loaded `mise-main`. The newer directories could have sat there indefinitely without changing the next terminal the operator opened.

On nanomachine the dotfiles told a different story. Each Zsh startup file contained a short managed block pointing into `~/.config/zsh/zim2/startup/`. Both generated initialization files were newer than their configurations. An interactive shell found Node in Mise's install tree; a noninteractive one found the Node shim. An emergency-mode probe reached a shell with normal Zim startup bypassed. There was even evidence of use beyond the original install: the account had imported three OpenCode fragments on November 1 and rebuilt its interactive configuration. **Zim2 was serving real shells.**

Then the interactive probe printed `MISE_CONFIG_DIR=unset`. Mise reported `~/.config/mise/config.toml` as the source for Node and pnpm. That explained why the tools worked, but the intended file was under `~/.config/mise2/config`. Tracing backward from the running shell found the missing step. Mise2 had generated `10-mise2-config.conf`, a small contribution that would select its configuration directory before the phase-20 Mise module activated. The file existed on the producer side. It wasn't among the inputs the Zim2 account had accepted. Zim had built an entirely valid early startup file from the inputs it *did* have.

[Sol's independent review](opencode://ses_e53a4250affe0e7PPySpfXXElb) reached the same distinction from the source alone. A provider record says, in effect, “this deployment has a fragment available.” Importing it into the chosen Zim host is what puts it in a shell. The host's status command could correctly report that its loaders, inputs and caches agreed without knowing that the operator intended one more input. The missing Mise2 Bash files were another sign that the account's Mise2 user install hadn't been completed. The record establishes that state; it doesn't tell us why the step was missed.

The assistant called this “disengaged” and recommended adopting Zim2 while leaving Mise on the ordinary config. That word made a missed installation step sound like a failure of the design. Two claims in the assessment also needed correcting. The [earlier `zimtest` rehearsal](/doc/config/zimtest-rehearsal.md) *had* demonstrated config selection in a different account. And the OpenCode inputs labelled `local` were healthy contributions, not a cause of failing status. What was missing was proof for **this account on nanomachine**. The operator wanted that proof before giving up the explicit connection: “i guess we keep going with the explicit first a little to make sure this machinery all works then switch over.”

## 3. Making full gen2 real

The first attempted activation stopped before changing shell startup. The assistant backed up the account's configuration, copied its working Mise config to the isolated root, and compared `mise current` under the two roots. The files were byte-for-byte the same. The selected tools were not. In the original setup Node resolved to **26.13.0**. With the copied config selected, an old `nodejs 24.11.1` entry in `~/.tool-versions` took precedence, and that version wasn't installed. Checking for a successful copy would have missed what checking the actual tool selection caught.

The old file also supplied **Yarn 1.22.19**, which the operator was still using. The assistant carried that declaration into the new config, saved `.tool-versions` in the private rollback directory, and compared again. This time Node, pnpm, Rust and Yarn all matched. The ordinary Mise config remained available. No shared tool installs had to be upgraded or pruned.

With `ZIM_HOST_DIR=/opt/zim2-main` set explicitly, the catalog dry run named a single command: `/opt/mise2-main/bin/install-user.sh`. Running the plan showed what that command actually did. It set Mise's npm package-manager preference to `pnpm`, wrote the two **staged** Bash activation files, and called the contributor installer. That last step imported `10-mise2-config.conf` into Zim2 and rebuilt its early initialization file. The Bash files stayed under `~/.config/mise2/`; ordinary Bash startup was a separate choice. In fresh Zsh processes, including a login shell in a real terminal, `MISE_CONFIG_DIR` now pointed to `~/.config/mise2/config`. Node ran as **26.13.0** and pnpm as **12.7.0**. Rust **1.99.1** and Yarn **1.22.19** remained selected, and the Node, pnpm and rustc executable paths matched the recorded originals.

That run answered part of the operator's runtime question. `RUNTIME_FLOW_EXECUTION` had delivered a catalog that could show a plan and execute it on the host. The entry in that plan still called an existing installer, which knew how to install Bash files and import Zim fragments. The November run demonstrated both pieces working together. It didn't demonstrate that the proposed shared, Effect-native runtime had replaced those scripts.

The operator had also asked that a missing `mise` no longer pass in silence. The install scripts were changed to report the missing executable and fail before editing startup files. A new status check opened a fresh Zsh process with the parent's `MISE_CONFIG_DIR` removed. A negative test gave the parent the *right* value but gave the child an empty startup directory. The check failed as intended: the account could no longer get a pass just by running status from an already configured shell.

Deploying that check uncovered a fault in the catalog itself. Inserting a reporter in the middle of the list renumbered the generated file for the existing cache reporter. The old file remained alongside the new one. Faced with two entries claiming the same operation, the runner refused to execute the status plan. The fix for this deployment was to append the new reporter, compare the superseded files against their replacements, and move the duplicates into the rollback directory. The [deployment record](/doc/config/gen2-cutover.md#redeploy-issue-actually-encountered) keeps the filenames and the remaining limitation: ordinary redeployment doesn't automatically retire them.

That left four real missing packages on nanomachine: `bat`, `eza`, `fzf` and `zoxide`. Terra's [Debian baseline](/doc/debian-baseline.md) let the operator inspect the package plan first. Apt proposed those four additions, with no upgrades or removals. A separate [permissions helper](/doc/debian-permissions.md) dealt with group-write access on five deployment directories, changing the directory roots rather than recursively changing the files they contained. The assistant deployed the installers; **the operator ran them**. Subsequent checks returned zero for the package baseline, directory permissions, Mise2 catalog status and Zim2 catalog status.

By then “it's live” had a precise meaning. On nanomachine, a newly opened shell used the prepared Zim2 startup and selected its tools from the intended Mise2 config. Someone could repeat the install, inspect the selected versions, and demonstrate that omitting the config-selection step made the check fail. Workhorse was still running its earlier setup. The operator's next question was what *other playbooks* they could try on nanomachine before asking their everyday shell to depend on it.

**Writing checkpoint:** chapters 1–3 are ready for review. Chapter 4 begins with the Git, pnpm and Atuin trials.
