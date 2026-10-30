---
# ssh-key -- operator authorized_keys as MACHINE POLICY (playbook, not
# mkosi plumbing; the provision runner merely consumes this via
# etc/provision/<machine>). Keys live as individual files under
# files/ssh-key/keys/ (one pubkey per file, filename = provenance); the
# install lane assembles them in sorted order into /root/.ssh/
# authorized_keys, idempotently (rewrite only on content change). Works
# on any target the playbooks run against: built images via
# machine-install-provision, machined subvolumes, or the host itself.
# Adding an operator = add a key file; nothing else changes.
- hosts: all
  vars:
    TYPE: ssh-key
    INSTANCE: main
    RUNTIME_FLOW_EXECUTION: true
    ETC_FILES:
      - name: keys
        # src names files/ssh-key/keys/ (one pubkey per file, filename =
        # provenance); copyDir true routes the whole directory through.
        src: keys
        copyDir: true
    BINS:
      - name: install.sh
        content: |
          set -e
          umask 077
          mkdir -p /root/.ssh
          tmp="$(mktemp /root/.ssh/authorized_keys.new.XXXXXX)"
          # collect every key file under the deployed dir (the copyDir
          # materialization nests by name; find is convention-proof)
          find "${DIR}/etc/keys" -type f -print0 | sort -z |
            while IFS= read -r -d '' f; do cat "$f" >> "$tmp"; done
          if [ ! -s "$tmp" ]; then
              echo "ssh-key: no keys under ${DIR}/etc/keys; leaving authorized_keys untouched" >&2
              rm -f "$tmp"
              exit 0
          fi
          if cmp -s -- "$tmp" /root/.ssh/authorized_keys; then
              rm -f "$tmp"
          else
              mv -f -- "$tmp" /root/.ssh/authorized_keys
          fi
          chmod 700 /root/.ssh
          chmod 600 /root/.ssh/authorized_keys
  tasks:
    - import_tasks: tasks/compfuzor.includes
