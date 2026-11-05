---
# ssh-sleep-lock.etc.pb — make the keyring forget SSH key passphrases before sleep.
#
# History: this unit ran `/usr/bin/ssh-add -D` against
# SSH_AUTH_SOCK=%t/ssh-agent.sock — the pre-overhaul rendezvous of the old
# self-hosted ssh-agent.srv.pb. Both halves are dead now: ssh-agent.opt.pb
# (2026-10-06) retired that unit and its socket, and under the gcr channel
# gcr-ssh-agent serves keys dynamically from ~/.ssh with passphrases read
# from the keyring per use — `ssh-add -D` clears identities only
# ephemerally (gcr re-offers the key next use), so it is the wrong forget
# model entirely. The correct "make the agent forget before sleep" is
# locking the keyring: `gmellon lock` on the login collection, where
# `gmellon ssh-add` stores SSH key passphrases (the `default` alias
# normally points there). Already-locked is a successful no-op that makes
# no Lock call, so repeated suspends are free.
#
# Robustness in the suspend path (the 2am lid-close reasoning):
# - sleep.target activates this unit via Wants= with ordering Before=, so
#   the suspend job WAITS for this unit's start job. A hang would wedge
#   sleep — hence TimeoutStartSec=5s: a stuck D-Bus exchange is killed,
#   the job fails, suspend proceeds with the keyring possibly still
#   unlocked (a recorded, reviewable failure — better than a machine that
#   refuses to sleep).
# - Failure does NOT block sleep: Wants= is non-gating. A missing gmellon
#   shim or a dead keyring/bus (gmellon exits 4) fails the unit loudly in
#   the journal — Let It Fail — and the next suspend retries naturally
#   (oneshot without RemainAfterExit returns to inactive after each run).
#   No ExecCondition existence probes that would launder the failure into
#   a silent success.
# - Restart is explicitly "no" (overriding the on-failure default):
#   retrying a failed lock in a background loop mid-suspend is noise, not
#   recovery.
# - SYSTEMD_START: false — install must not run `gmellon lock` at deploy
#   time via enable --now; the unit is sleep-triggered, not
#   session-start. Deploy only enables it.
# - USERMODE alone routes generation + install to user scope
#   (common.user.yaml: SYSTEMD_SCOPE=user, SYSTEMD_UNIT_DIR=
#   ~/.config/systemd/user, SYSTEMD_INSTALL=user; cf. afk-dim.srv.pb):
#   etc/ssh-sleep-lock.service + bin/install-service-user.sh, which links
#   into ~/.config/systemd/user/ and runs `systemctl --user enable` (no
#   sudo anywhere).
#
# The gmellon binary: user-manager units have a minimal PATH, and gmellon
# is installed as a mise shim. The default below lets systemd expand %h;
# the shim is a symlink to mise dispatching on argv[0], so it needs no
# PATH. Override per host where gmellon lives elsewhere.
- hosts: all
  vars:
    TYPE: ssh-sleep-lock
    gmellon_bin: "%h/.local/share/mise/shims/gmellon"
    # Collections to lock before sleep, one ExecStart line each. gmellon
    # ssh-add stores passphrases in the `default`-alias collection, which
    # is normally `login`; extend only when a host stores SSH passphrases
    # elsewhere.
    ssh_sleep_lock_collections: [login]
    USERMODE: True
    SYSTEMD_START: False
    SYSTEMD_UNITS:
      Description: Lock the keyring holding SSH key passphrases before sleep
      Before: sleep.target suspend.target hibernate.target hybrid-sleep.target
    SYSTEMD_SERVICES:
      Type: oneshot
      ExecStart: "{{ ssh_sleep_lock_collections | map('regex_replace', '^', gmellon_bin ~ ' lock ') | list }}"
      Restart: "no"
      TimeoutStartSec: 5s
    SYSTEMD_INSTALLS:
      WantedBy: sleep.target suspend.target hibernate.target hybrid-sleep.target
  tasks:
    - import_tasks: tasks/compfuzor.includes
