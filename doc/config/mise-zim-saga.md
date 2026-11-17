---
type: CaseStory
title: The Mise and Zim saga — from a working v2 to a disputed promotion
description: A six-chapter account of what the operator built and verified on nanomachine, how the assignment to promote it changed, and where the work stopped.
resource: /doc/config/mise-zim-saga.md
status: draft
generated: {at: '2026-11-06', by: 'model:openai/gpt-6.2-astra'}
sources:
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: The operator's requests, live observations, delegation instructions, stop, and retrospective across all six chapters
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
  - resource: /doc/config/definitions.md
    title: What named configuration recipes add to the shared CONFIG runtime
  - resource: /doc/config/log.md
    title: Repository record of the six-commit promotion and its deployment boundary
  - resource: opencode://ses_e51416895ffen14P5TPyt5lkOg
    title: G's account of the six source commits and their verification boundary
---

# The Mise and Zim saga: from a working v2 to a disputed promotion

“but it's live, somewhere now. this has been the desire.” After a long effort to build a new shell setup, the operator wanted to know whether it was ready to become the everyday one. There was a machine where we could begin answering that question by opening a shell: nanomachine. After the live trials there, the operator said, “do the promotion.”

That instruction is the turning point. The assistant asked G to preserve a design choice from the old playbook and change shared machinery alongside the move to ordinary names. By the time the operator learned the scope, they had to ask what system they even had. At the close of the episode, nanomachine still ran the verified v2, workhorse still ran its earlier setup, and the six promotion commits existed only in source.

## Chapters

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

## 4. Earning the decision to promote

The most revealing Git test was turning something *off*. G imported two fragments into Zim2 on nanomachine: one supplied the interactive defaults `B=main` and `BOOKMARK=main`; the other supplied functions including `git_branch` and `pushIt`. A caller who set a different bookmark kept it. A second import left one copy of each fragment. Checking that the functions existed required neither pushing a branch nor touching a repository.

Then G disabled just the defaults fragment. The next shell still said `B=main`. This time the loader explained why: the configuration file had changed, but Zim was still sourcing the previous `init.zsh`. The generic configuration command had done its job assembling the file; it didn't build Zim's shell cache. After an explicit Zim rebuild, the defaults disappeared and the functions remained. Re-enabling and rebuilding brought the defaults back. That gave the operator a reproducible explanation for a stale shell, and showed that someone could change one contributor without losing the three OpenCode fragments already there.

The pnpm concern began with a contradiction in the playbook. Its comment promised to add pnpm's directories *after* Mise activation; its phase was 12, and activation ran at 20. A terminal test showed that a path appended after activation survived the first prompt and a change of directory. G moved the contribution to phase 26, after both Mise and the account's phase-25 `user-bin` module. In scripts, terminals and nested shells, `$PNPM_HOME/bin` and `$PNPM_HOME` each appeared once, after `/usr/local/bin`. There was a useful distinction here: the comment was wrong, but the feared loss of PATH entries on `cd` wasn't observed.

The more consequential pnpm finding was in the installer. Nanomachine already had a working `npm:pnpm` selection at 12.7.0. In a disposable config, the old installer's bare `pnpm` request tried to resolve a Windows asset; its separate Node command rewrote `node = "latest"` to `node = "26"`. The revised installer left the working selections alone. The new `/usr/local/bin` wrappers also worked outside an initialized shell: `npm prefix` printed the disposable project's directory, and an absent tool produced exit 127 instead of calling the wrapper again. Later fixtures checked a subtler case for both pnpm and Atuin: an executable can be absent **while its version is still declared**. The installers preserved those pins and stopped with a remedy. They also stopped if Mise couldn't report its inventory at all.

Atuin tested the operator's own suggestion: “i'd hope atuin.opt.pb has a wya to avoid double init in itself”. The existing host plugin ran at phase 55. Once the Atuin binary was installed, it would initialize history before the playbook's phase-90 module got its turn. Checking the exported `ATUIN_SESSION` would have been easy, but a child shell inherits that value before it has installed any of its own hooks. G made the later module check two things *in this Zsh process*: the `_atuin_preexec` function exists and `_atuin_precmd` is registered to run before the prompt. That's a small heuristic tied to the tested Atuin version, 18.24.5. It let the host plugin do the work once and the contributor do it when used alone.

Running the actual initialization twice corrected another mistaken diagnosis. Zsh already deduplicated the hook names; the test did **not** find double history records. What it did find was `atuin atuin` in the list of autosuggestion strategies. With the guard, a terminal had one entry, Ctrl-R invoked Atuin search, and a fresh child shell initialized for itself. Commands entered at the prompt showed up in a disposable Atuin history database. No one had to experiment on the operator's real history.

At the end of the [three trials](/doc/config/contributor-trials.md), both Mise and Zim status passed. Atuin was the only tool added; Node, pnpm, Rust and Yarn retained their selections. The operator now had a particular implementation to point at: these modules, in this order, running together on nanomachine, with the failure cases written down. When the assistant said the next step was to make *this verified gen2 behavior* the ordinary setup, the operator replied: “do the promotion”.

## 5. What “do the promotion” became

The operator had already described the direction: “replace our v1 wiwth the v2 and thus drop the `2` from dirs as we go”. Some migration work really did follow from that. A generated loader named the config and cache it would read. A pnpm wrapper still pointed at `~/.config/mise2/config`. Renaming `/opt/zim2-main` alone would leave references to the old paths. And the two hosts had different authoritative tool lists: nanomachine needed to carry its numbered config forward; workhorse needed to keep its ordinary config. Copying one recipe blindly onto both would undo exactly the care taken in chapter 3.

The assistant's public plan was to deal with those differences, switch nanomachine first, then workhorse. Its assignment to G went further. It expressly said to **keep** the unnumbered playbook's `CONFIG_DEFINITIONS` integration, extend the dotfile wiring to honor `ZDOTDIR`, delete the numbered source playbooks after updating their consumers, and change future machine provisioning and test-account setup. The [preparation record](/doc/config/gen2-cutover.md#ordinary-name-promotion-commissioned) preserves that choice. It was the assistant's instruction to G; the operator had not selected that combination.

The configuration difference is small enough to explain using the two files Zim actually needs. V2 said, in effect, “here are the recipes to assemble `zimenv` and `zimrc`.” The ordinary playbook put those recipes under the name `zim`, then told the installer to use that group. Both forms already used Compfuzor's shared configuration runtime. The [named form](/doc/config/definitions.md) lets a deployment keep multiple recipe groups independently addressable, each with its own spec and commands. It doesn't change how a prompt starts or how Mise selects Node. The assistant had seen that this capability was added to the ordinary playbook later and wanted to avoid losing it. No trial on nanomachine had shown a need for it. A reason to *consider* the option became an instruction to *build* it.

G's six commits show where that assignment went:

| Commit | What it changed |
| --- | --- |
| `bb4abb64` | Extended the shared path selector. Given a directory from `ZDOTDIR`, it could now append `.zshenv` or `.zshrc`. This changed the Python compiler, TypeScript runtime and built bundle. Tested v2 had targeted the files in `$HOME`. |
| `bdfe508b` | Put v2's prepared loaders, phase-25 `user-bin` and catalog execution under `zim.opt.pb`, retaining the named `zim` recipes. Changed contributor discovery to drop its numbered-registry fallback and removed `zim2.opt.pb` and its source-directory symlink. |
| `8b833fa1` | Put the phase-10 config selector, cache tools and fresh-shell health check under `mise.opt.pb`. The ordinary Mise config and actual Bash dotfiles became the defaults; explicit `MISE_CONFIG_DIR` took precedence in the maintenance tools as well. Removed `mise2.opt.pb` and its numbered selector module. |
| `ba978b7a` | Formatted the selector validation. It did not introduce another behavior change. |
| `55a7c2c0` | Redirected pnpm, Atuin and ProtonGE defaults, mkosi machine provisioning and the test-account setup to the ordinary names. Future runs from the checkout would use those choices. |
| `33834b2d` | Updated the maintained documentation to describe the new source layout and record that live migration was still pending. |

These commits touched 38 distinct paths. Reading the diffs answered one urgent question: v2's work had **not** been replaced wholesale by v1. The resulting Zim module roster matched the pre-promotion v2 source exactly, as did Mise's cache-area declarations and list of status checks. The loaders still used prepared state. The tested pnpm ordering and Atuin guard survived. But the ordinary playbooks were now a new combination, and the numbered files someone might naturally open for comparison were gone from that checkout.

The operator saw this happening and said, “DO NOT interrupt it.” The assistant let G finish its source work and stopped the deployment. G reported passing focused compiler, loader-wiring, render and Mise integration checks, plus typechecking and a runtime build. No promotion commit was pushed and no shell was switched. The [repository log](/doc/config/log.md#gen2-promotion-ordinary-miseoptpbzimoptpb-own-the-verified-behavior) records a source result; chapter 4 records a running one.

## 6. What we had when we stopped

“v2 i thought was wht we were working on?” had a direct answer. **Yes. V2 was still running on nanomachine. The promotion had changed what the checkout would build next.** At the close of this session, the three places the operator cared about were in three different states:

| Where | What was actually there |
| --- | --- |
| **Nanomachine** | The numbered `mise2-main` and `zim2-main` deployments, with the imported Git, pnpm, Atuin and OpenCode contributions. The clean live statuses and fresh-shell trials belonged to this setup. |
| **Workhorse** | The earlier ordinary `mise-main` and `zim-main` setup was still wired into startup. Its working tool config and its own Android SDK, bright and tta contributions were intact. |
| **The repository at the stop** | The six source commits described above. G had rendered and tested the combined ordinary-name version in scratch. Neither host had run that version as its everyday shell. |

The parent had inventoried both accounts, taken private backups, prepared migration scripts and checked the loader tool on nanomachine. Inventory had found real issues worth retaining: nanomachine's Bash login still depended on its `.profile`; the extra Mise calls in workhorse's Bash files were inside mislabelled `opencode-git` blocks. Those discoveries could inform a later migration. The scripts to change live startup had not been run. No numbered deployment had to be recovered to keep using nanomachine.

Why couldn't the source tests settle the matter? Consider the check that had caught the missing import in chapter 2. In the numbered setup, the expected directory and Mise's built-in default were *different*. A fresh shell reporting the ordinary directory exposed the mistake. In the proposed setup they were the **same** directory. Even a shell that had never loaded the contribution could find the right tools and satisfy the directory comparison through fallback. A custom-root test still demonstrated the selector, but a green default-root check no longer answered “did this account import it?” That change may be perfectly reasonable if the aim is to need less explicit configuration. It changes what the evidence means. Counting the same modules and passing a test suite couldn't give the new configuration the live history of the old one.

The operator kept asking increasingly basic questions: what had been removed, what a “config def” was, whether it belonged to the runtime at all. Those were questions the assistant's assignment had created. The operator put the cost plainly: “i am so fucking out of energy for this shit. i worked on this for so long.” They also said, “there's stuff here that needs considering and dealing with, unfortunately. you aren't completely wrong.” The technical considerations were real. The mistake was spending the operator's decision to promote a tested shell on a bundle of other decisions, then asking them to understand that bundle after it had been built.

The working shell, the usefulness of named recipes in other deployments, and the direction of the larger runtime could each be judged on their own evidence. The session ended with the first demonstrated, the second available for discussion, and no agreement that the six-commit combination should become either host's shell.

*Subsequent source-history note:* commit `ca7c3921` restored the numbered playbooks as references. That explains why a later reader can find `mise2.opt.pb` and `zim2.opt.pb` in the repository despite their removal in chapter 5. Restoring the comparison files did not itself deploy a shell or settle the design choice.
