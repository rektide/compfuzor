---
- hosts: all
  vars:
    TYPE: machines
    INSTANCE: main
    # Petname-keyed ansible inventory tooling for machined machines +
    # hand-listed systems (beads ticket compfuzor-mkosi-inventory). One
    # generated bin: machines-inventory.ts (render | list | gc). Machine
    # records are machines.d drop-ins (one file per machine, key=value);
    # user drop-ins in ~/.config/machines/machines.d hold assignments and
    # survive re-renders — etc/ is regenerated here and never holds state.
    ETC_DIRS:
      # Seed input for machine-record drop-ins (user drop-ins live in
      # ~/.config/machines/machines.d and win per key). Empty by default:
      # petnames are assigned at runtime into the user dir, so nothing is
      # seeded for unknown machines.
      - machines.d
    ETC_FILES:
      # Hand-maintained escape hatch: extra hosts merged verbatim into the
      # rendered inventory's [systems] group. See the seed's comments.
      - name: systems.conf
        content: |
          # systems.conf — hand-maintained extra systems, merged by
          # `machines-inventory render` into the [systems] group of the
          # rendered inventory (default ~/.ansible/hosts). One ansible
          # inventory line per system, # comments:
          #
          #   <name> ansible_host=<host-or-ip> [key=value ...]
          #
          # These are NOT managed by machined — the escape hatch for bare
          # systems, VPS boxes, and anything else that should sit beside
          # the petnamed machines. Edit freely; render copies the lines
          # verbatim.
          #
          # example (uncomment and adjust):
          #nas ansible_host=192.168.1.40 ansible_user=admin
      # How-we-run-ansible doc (three transports, records, the debos-console
      # anchor), shipped beside the bin it documents. Source of truth:
      # files/machines/transports.md (lookup, like mkosi.src.pb's kit files).
      - name: transports.md
        content: "{{ lookup('file', '../../files/machines/transports.md') }}"
    BINS:
      # Raw TypeScript bin (node type stripping; no wrapper, no build).
      - name: machines-inventory.ts
        src: machines-inventory.ts
        raw: true
        mode: "0755"
    README: |
      # machines-main

      Petname-keyed ansible inventory for machined machines and
      hand-listed systems. Enumerates `machinectl list-images` +
      `machinectl list`, assigns each machine a STABLE adjective-noun
      petname (e.g. bright-kudu), and renders `~/.ansible/hosts` plus a
      human-readable `~/.ansible/petnames` table. Beads ticket:
      compfuzor-mkosi-inventory. mkosi's machine tools (image build /
      install / provision) are expected to consume this system rather
      than grow their own.

      **Read `etc/transports.md` first** — how we run ansible against
      machines: the three faces of one machine (live ssh by petname,
      powered-off chroot, nspawn provisioning), inventory regen, the
      record system, and the debos-console anchor.

      ## quick start

          bin/machines-inventory.ts render     # refresh inventory (idempotent)
          bin/machines-inventory.ts list       # peek without writing
          bin/machines-inventory.ts gc         # stub: report stale, change nothing
          ansible <petname> -m ping \
            -e ansible_ssh_private_key_file=~/.ssh/dynabook

      ## bins (`bin/`)

      | bin | what it does |
      |---|---|
      | `machines-inventory.ts render` | regenerate inventory + table; first-seen machines get a new unused petname, known machines keep theirs forever |
      | `machines-inventory.ts list` | print the petname table to stdout; writes nothing |
      | `machines-inventory.ts gc` | stub: print stale records that would be reclaimed; changes nothing |

      `--out PATH` (env `MACHINES_INVENTORY`) overrides the inventory path
      (default `~/.ansible/hosts`); the petname table lands beside it.
      `--dropins PATH` (env `MACHINES_DROPINS`) overrides the user drop-in
      dir.

      ## machine records: machines.d drop-ins

      Records follow the Zim config drop-in pattern (inputs + drop-ins +
      assembly). One file per machine, filename = machine name,
      `key=value` lines, assembled from two inputs (user values win per
      key):

      - seed `/opt/machines-main/etc/machines.d/` — rendered by the
        playbook; regenerated on every run; seeds only, never hand-edit;
      - user `~/.config/machines/machines.d/` — survives re-renders;
        `render` writes newly assigned petnames HERE, so assignments are
        individually readable and editable per machine.

      Keys: `petname=<adjective-noun>` (required for inventory presence);
      `packages=` is RESERVED — the per-machine package/playbook combine
      case; parsed by nothing today (drop-in files document it in their
      headers).

      Legacy migration: the former single map `var/petnames.json` is
      imported into user drop-ins once (guarded by a
      `var/petnames.json.imported` marker); the json is left in place
      (deliberate cleanup later) and never read again.

      ## petname stability contract

      - A machine keeps its petname for its whole life.
      - Removed machines KEEP their drop-in records and their petname
        reservation: nothing is auto-pruned. A future `gc` verb will
        retire stale records deliberately; today `gc` only reports them.
      - Wordlists are embedded in the bin and walked deterministically,
        so a fresh record set re-derives the same petnames for the same
        machine set.

      ## inventory shape

          [machines]
          bright-kudu ansible_host=debos-console ansible_user=root

          [machines_chroot]
          bright-kudu-chroot ansible_connection=chroot ansible_host=/var/lib/machines/debos-console

          [systems]
          (verbatim lines from etc/systems.conf)

      - `[machines]` — ssh transport: `ansible_host` is the machined
        name, resolved by nss-mymachines (nsswitch `mymachines`) WHILE
        the machine runs.
      - `[machines_chroot]` — chroot transport into the machine's tree;
        works while it is POWERED OFF (verified capability; see ticket
        compfuzor-mkosi-transport-chroot). Distinct `<petname>-chroot`
        inventory names keep the two transports from merging into one
        ambiguous host. (ansible's INI parser rejects a literal
        `[machines:chroot]` section — unknown modifier — hence the
        underscore group.)
      - Stale records stay OUT of the inventory (their names no longer
        resolve) but persist as drop-ins.
      - `render` writes `~/.ansible.cfg` ONLY if absent (pointing
        `inventory = ~/.ansible/hosts`); an existing ansible.cfg is never
        touched — a note is printed instead.

      ## the ssh key gotcha

      This host has NO default-identity key usable for machines: a naive
      `~/.ssh/*.pub` glob once grabbed an agent-guarded key. Pass the key
      explicitly:

          ansible <petname> -m ping -e ansible_ssh_private_key_file=~/.ssh/dynabook

      (or `ANSIBLE_SSH_PRIVATE_KEY_FILE`, or a private ansible.cfg — the
      inventory deliberately does not pick a key for you.)

      ## systems.conf (hand-maintained escape hatch)

      `etc/systems.conf` lists non-machined systems, one ansible
      inventory line per name; `render` merges the lines verbatim into
      the `[systems]` group. See the file's own comments for the format.

      ## consumers

      mkosi machine tooling (`mkosi.src.pb`, `bin/machine-install.ts`)
      targets machines managed here: after installing a machine image,
      run `machines-inventory.ts render` and drive the machine by
      petname.
  tasks:
    - import_tasks: tasks/compfuzor.includes
