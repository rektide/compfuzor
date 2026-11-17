---
type: CaseStory
title: The Mise and Zim saga — from a working v2 to a disputed promotion
description: A chapter outline for the November 5–6 account of what the operator wanted to promote, what ran on nanomachine, and where the promotion departed from that evidence.
resource: /doc/config/mise-zim-saga.md
status: draft
generated: {at: '2026-11-06', by: 'model:openai/gpt-6.2-astra'}
sources:
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: The operator's requests, the assistant's instructions to G, the stop, and the request for a chapter-by-chapter account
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

**Writing checkpoint:** introduction and chapter order for review. Chapter 1 is next after the operator's check-in.
