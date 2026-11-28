# transports — how we run ansible against machines

One machine, three faces. Running example throughout: the machine image
`mkosi-console`, petname `amber-axolotl`, record
`machines.d/mkosi-console`.

## live: SSH by petname

    ansible amber-axolotl -m ping \
      -e ansible_ssh_private_key_file=~/.ssh/dynabook

- The `[machines]` inventory group sets `ansible_host` to the MACHINED
  name; it resolves via nss-mymachines (nsswitch `mymachines`) only WHILE
  the machine runs. `machinectl start mkosi-console` first.
- This host has NO default ssh identities usable for machines: a naive
  `~/.ssh/*.pub` glob once grabbed an agent-guarded key. Always pass the
  key explicitly (`-e ansible_ssh_private_key_file=...`, or
  `ANSIBLE_SSH_PRIVATE_KEY_FILE`).
- First contact: `ANSIBLE_HOST_KEY_CHECKING=False` — machine addresses
  are veth-local and change across boots, so host keys churn.

## powered-off: chroot by `<petname>-chroot`

    sudo -n ansible amber-axolotl-chroot -m ping

- The `[machines_chroot]` group sets `ansible_connection=chroot` with
  `ansible_host=/var/lib/machines/<machine>`: it works while the machine
  is POWERED OFF — the tree is just a subvolume sitting on disk.
- Needs root (`sudo -n`). Inside the chroot, `/usr/local/bin` is not on
  PATH: call provisioned tools by absolute path
  (`/usr/local/bin/mise`, `/opt/machines-main/bin/...`).

## provisioning: machine-install-provision

    bin/machine-install-provision mkosi-console [playbook.pb ...]

(from mkosi.src.pb's `bin/`, run in the mkosi-git dir.) nspawn
direct-exec, no boot: the compfuzor checkout bind-mounts read-only at
`/opt/compfuzor` and ansible runs `USERMODE=True` inside the machine
tree. Playbooks resolve data-driven: CLI args win; else the mkosi tree's
`etc/provision/<machine>` (one playbook per line); else the defaults
(mise + zim).

## inventory regen & machine records

    /opt/machines-main/bin/machines-inventory.ts render

Regenerates `~/.ansible/hosts` and the `~/.ansible/petnames` table from
live machined state. Petnames are STABLE: a machine keeps its petname
for its whole life; removed machines keep their records (nothing
auto-prunes; `gc` reports stale entries and retires nothing — yet).

Records are drop-ins, one file per machine, named for the machine
(`machines.d/<machine>`), assembled from two inputs:

- the playbook seed `/opt/machines-main/etc/machines.d/` — regenerated
  on playbook runs; seeds only, never hand-edit;
- the user drop-in dir `~/.config/machines/machines.d/` — survives
  re-renders; `render` writes newly assigned petnames here; user values
  win when both inputs define a machine.

`key=value` lines: `petname=` (required for inventory presence) and the
RESERVED `packages=` — the wishful-thinking per-machine
package/playbook combine case; parsed by nothing today.

Non-machined systems: hand-maintain
`/opt/machines-main/etc/systems.conf` (one ansible inventory line each);
render copies the lines verbatim into the `[systems]` group.

## what is mkosi-console (historically debos-console)

The console-tier machine built by `mkosi.src.pb` (`sudo bin/seedbuild.ts build
console`, `mkosi.images/console`): a headless mid tier — dev, container
runtimes, cli media/audio; no graphical environment, no virt daemons, no
database — 384 packages on forky/sid. Delivered btrfs-natively as a
SUBVOLUME in `/var/lib/machines/mkosi-console` (`machine-install.ts`).
The name is mkosi's Output naming: builder `mkosi` + tier `console`.
Outputs were renamed debos-* → mkosi-* on 2026-11-16 (the debos name was
carryover from this line's earlier debos-built era; a machine installed
under the old name keeps it until deliberately recreated).
