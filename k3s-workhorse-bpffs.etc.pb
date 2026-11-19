---
# Workhorse only. Render without installing by default. To install on the
# verified host (use -K if sudo requires a password):
#   ansible-playbook -i 'localhost,' -c local -K k3s-workhorse-bpffs.etc.pb -e WORKHORSE_BPFFS_INSTALL=true
# The installer only reloads systemd; it does not run the pre-start hook.
# Check `systemctl show -p DropInPaths -p ExecStartPre k3s-server-workhorse-voodoowarez-com.service`
# after installation to confirm the new hook and the existing pre-start steps.
# For a live fix, first verify the exact bpf mount in PID 1's namespace, then
# use `sudo mount --make-shared /sys/fs/bpf` from that namespace. Check the
# mount in k3s and its containerd child too; reloading cannot fix a private
# copy in another mount namespace. Do not restart k3s to test this drop-in.
# After the next planned boot, check the k3s journal for the pre-start message,
# `findmnt -N <pid> -M /sys/fs/bpf -o TARGET,FSTYPE,PROPAGATION` for PID 1 and
# the new k3s/containerd PIDs, and Cilium's DaemonSet readiness and node taint.
# DiskPressure is independent of this mount fix.
- hosts: all
  vars:
    TYPE: k3s-workhorse-bpffs
    WORKHORSE_BPFFS_INSTALL: false
    SYSTEMD_THUNK_BYPASS: true
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    workhorse_k3s_unit: k3s-server-workhorse-voodoowarez-com.service
    workhorse_dropin_dir: "/etc/systemd/system/{{ workhorse_k3s_unit }}.d"
    workhorse_dropin_name: 50-compfuzor-bpffs-shared.conf
    SYSTEMD_DROPINS:
      50-compfuzor-bpffs-shared:
        target: "{{ workhorse_k3s_unit }}"
        scope: system
        SYSTEMD_SERVICES:
          comments: |
            Cilium's HostToContainer mount needs shared/slave propagation;
            its Bidirectional mount needs shared. Use the existing exact bpffs
            mount, normally set up by systemd's early API mount setup. If it
            is missing or this hook is isolated from PID 1's mount namespace,
            fail k3s startup rather than change /sys (or a private copy).
          # The ':' prefix leaves shell dollar expansions to /bin/sh. Append
          # to the unit's existing pre-start checks without replacing them.
          ExecStartPre: >-
            :/bin/sh -ec '
            ns=$(/usr/bin/readlink /proc/self/ns/mnt);
            host_ns=$(/usr/bin/readlink /proc/1/ns/mnt);
            if [ "$ns" != "$host_ns" ]; then
              echo "bpffs: k3s pre-start must run in the host mount namespace" >&2; exit 1;
            fi;
            state=$(/usr/bin/findmnt --first-only -nro TARGET,FSTYPE,PROPAGATION --target /sys/fs/bpf);
            case "$state" in
              "/sys/fs/bpf bpf shared"|"/sys/fs/bpf bpf shared,"*)
                echo "bpffs: /sys/fs/bpf already shared";;
              "/sys/fs/bpf bpf "*)
                /usr/bin/mount --make-shared /sys/fs/bpf;
                echo "bpffs: made /sys/fs/bpf shared";;
              *) echo "bpffs: expected an exact bpf mount at /sys/fs/bpf, found: $state" >&2; exit 1;;
            esac'

  tasks:
    - name: Check the existing Workhorse k3s unit before installation
      when: WORKHORSE_BPFFS_INSTALL | bool
      block:
        - ansible.builtin.stat:
            path: "/etc/systemd/system/{{ workhorse_k3s_unit }}"
            follow: false
          register: workhorse_unit_entry
        - ansible.builtin.stat:
            path: "/etc/systemd/system/{{ workhorse_k3s_unit }}"
            follow: true
          register: workhorse_unit_target
        - ansible.builtin.assert:
            that:
              - workhorse_unit_target.stat.isreg | default(false)
              - workhorse_unit_entry.stat.uid == 0
            fail_msg: "Expected a root-managed Workhorse k3s unit in /etc/systemd/system; not installing."

    - import_tasks: tasks/compfuzor.includes

    - name: Install only the Workhorse k3s drop-in
      when: WORKHORSE_BPFFS_INSTALL | bool
      become: true
      block:
        - ansible.builtin.stat:
            path: "{{ workhorse_dropin_dir }}"
            follow: false
          register: workhorse_dropin_dir_stat
        - ansible.builtin.assert:
            that:
              - not workhorse_dropin_dir_stat.stat.exists or (workhorse_dropin_dir_stat.stat.isdir and workhorse_dropin_dir_stat.stat.uid == 0)
            fail_msg: "Expected an absent or root-owned Workhorse drop-in directory, not a symlink."
        - ansible.builtin.file:
            path: "{{ workhorse_dropin_dir }}"
            state: directory
            owner: root
            group: root
            mode: '0755'
          when: not workhorse_dropin_dir_stat.stat.exists
        - ansible.builtin.copy:
            src: "{{ ETC }}/{{ workhorse_k3s_unit }}.d/{{ workhorse_dropin_name }}"
            dest: "{{ workhorse_dropin_dir }}/{{ workhorse_dropin_name }}"
            follow: false
            owner: root
            group: root
            mode: '0644'
          notify: Reload systemd without restarting k3s

  handlers:
    - name: Reload systemd without restarting k3s
      become: true
      ansible.builtin.systemd_service:
        daemon_reload: true
