# compfuzor — running playbooks locally

Compfuzor playbooks are Ansible playbooks (`.pb`); each generates a subsystem's
config/scripts under a type-derived dir, then optionally installs them.

Keep site and host values in `~/.ansible/private/<profile>.yml` (mode `0600`).
Symlink that file into the checkout's gitignored `private/` directory and pass
`-e @private/<profile>.yml`. Commit reusable playbooks and templates; keep the
private YAML as the source of truth for each installation.

## Previously deployed configuration

Playbooks create or update the configuration they currently declare. If a
config file moves or drops out of the playbook, leave the old deployed file
in place. Keep migration and cleanup of previous deployments out of playbooks.

## Invoking locally

Playbooks are `- hosts: all` and SSH to `localhost` without an inventory. Always
use the **local connector**:

```
ansible-playbook -i 'localhost,' -c local <name>.pb
```

Syntax-check (no connector needed):

```
ansible-playbook <name>.pb --syntax-check
```

## Bypass flags

Subsystems that need `become` (apt, `/etc/modules-load.d`, linking into
`/etc/systemd/system`, …) require passwordless sudo (`sudo -n true`). Skip any
subsystem with `-e <NAME>_BYPASS=True`:

| Flag | Skips |
|---|---|
| `PKGS_BYPASS` / `APT_BYPASS` | apt package install / apt repo config |
| `MODULES_BYPASS` | `/etc/modules-load.d` kernel module loading |
| `SYSTEMD_INSTALL_BYPASS` | systemd unit-file + install-script generation |
| `SYSTEMD_THUNK_BYPASS` | systemd enable/restart |
| `BINS_BYPASS` / `BINS_RUN_BYPASS` | bin generation / running bins |
| `DIR_BYPASS` / `FS_BYPASS` | directory + file creation |
| `LINKS_BYPASS` | symlinks into system dirs |
| `REPO_BYPASS` / `GIT_BYPASS` | source checkout |
| `ENV_BYPASS` | env file emission |
| `USERMODE=True` | user scope (`~/.config`, user systemd, no sudo) |

Iterate without side effects:

```
ansible-playbook -i 'localhost,' -c local <name>.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e MODULES_BYPASS=True \
  -e SYSTEMD_THUNK_BYPASS=True
```

## Where output lands

`DIR` = `{{<TYPE>S_DIR}}/{{NAME}}`, set by `vars/types/<type>.yaml` (bases in
`vars/common.yaml`). `NAME` defaults to `TYPE[-INSTANCE][-SUBINSTANCE]`.

| Suffix | Base dir |
|---|---|
| `.src.pb` | `/usr/local/src` (SRCS_DIR) |
| `.opt.pb` `.pkg.pb` `.repo.pb` | `/opt` (OPTS_DIR) |
| `.etc.pb` | `/etc/opt` (ETCS_DIR) |
| `.srv.pb` | `/srv` (SRVS_DIR) |

Under DIR: `bin/` (scripts), `etc/` (config, symlink to ETCS_DIR/NAME), `env`,
`env.export`, `README.md`.

## Parameters worth keeping for a rerun

When a later run or rebuild would benefit from knowing a choice made by the
play, record its effective value in the deployment's `ENV` (or name an existing
variable in `ENV_LIST`). For example, a source build can keep its chosen prefix
and build options beside its generated scripts. Use stable parameter names and
document how to reuse them; `env` and `env.export` are generated outputs, not
Ansible vars files. Explicit inputs on a later run take precedence. If the play
needs no such parameters, add nothing. Keep credentials and private profile
contents out of these files.

## Authoring: Jinja vs shell in generated content

Generated shell bodies are Jinja-parsed. Bash `${#array[@]}` opens a Jinja
comment — escape as `${{'{#'}}array[@]}` (see apply-patches in vars/common.yaml).
Guard undefined lookups before testing them: `(X|default('')) is string`, not
`X is string`. Eager SUBSYSTEM materialization renders every subsystem spec, so
both failure classes break whole renders, not just the declaring playbook.
To render nested declaration data, use the `template_value` lookup (task-level
templar); the `resolve` filter silently swallows MarkerError in rich task scopes.
