---
- hosts: all
  vars:
    TYPE: k3s-workhorse-bpffs
    WORKHORSE_BPFFS_INSTALL: false
    README: |
      # Workhorse k3s mount propagation

      Cilium needs host-to-container propagation for pinning BPF maps and
      accessing CNI network namespaces. A private source mount prevents
      containerd from starting the agent. These Workhorse-only systemd drop-ins
      append two checks to the existing k3s pre-start sequence in the host
      mount namespace:

      - Make the existing, exact `bpf` mount at `/sys/fs/bpf` shared.
      - Make `/run/netns` shared without sharing all of `/run`. If it is only
        a directory on `/run`, recursively bind it to itself first so any
        existing network namespace mounts underneath remain visible.

      Already-shared mounts are left alone. Unexpected mount types or a
      private mount namespace stop startup rather than changing a parent
      mount. No files, pinned maps, or mounted namespaces are removed.

      The playbook renders without installing by default. To install on
      Workhorse, run from this checkout (`-K` only if sudo prompts):

      ```sh
      ansible-playbook -i 'localhost,' -c local k3s-workhorse-bpffs.etc.pb \
        -e WORKHORSE_BPFFS_INSTALL=true
      ```

      Installation only reloads systemd; it neither runs the hooks nor
      restarts k3s. Check `systemctl show -p DropInPaths -p ExecStartPre
      k3s-server-workhorse-voodoowarez-com.service` for both hooks and the
      original checks. At the next planned k3s start or boot, check the k3s
      journal, then `findmnt -N <pid> -M <path> -o TARGET,FSTYPE,PROPAGATION`
      for each path in PID 1, k3s, and its containerd child. Verify that
      Cilium is Ready and its scheduling taint is gone. The hooks do not fix
      disk pressure or API/etcd instability.
    SYSTEMD_THUNK_BYPASS: true
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    workhorse_k3s_unit: k3s-server-workhorse-voodoowarez-com.service
    workhorse_dropin_dir: "/etc/systemd/system/{{ workhorse_k3s_unit }}.d"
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
      51-compfuzor-netns-shared:
        target: "{{ workhorse_k3s_unit }}"
        scope: system
        SYSTEMD_SERVICES:
          comments: |
            Share only the exact runtime netns mount, preserving any child
            namespace mounts. Never change the propagation of /run itself.
          ExecStartPre: >-
            :/bin/sh -ec '
            ns=$(/usr/bin/readlink /proc/self/ns/mnt);
            host_ns=$(/usr/bin/readlink /proc/1/ns/mnt);
            if [ "$ns" != "$host_ns" ]; then
              echo "netns: k3s pre-start must run in the host mount namespace" >&2; exit 1;
            fi;
            path=/run/netns;
            if [ -L "$path" ] || [ "$(/usr/bin/realpath -m /var/run/netns)" != "$path" ]; then
              echo "netns: expected the canonical runtime directory /run/netns" >&2; exit 1;
            fi;
            /usr/bin/mkdir -p -m 0755 -- "$path";
            if [ "$(/usr/bin/stat -c %%u -- "$path")" != 0 ]; then
              echo "netns: expected a root-owned directory" >&2; exit 1;
            fi;
            state=$(/usr/bin/findmnt --first-only -nro TARGET,FSTYPE,PROPAGATION --target "$path");
            case "$state" in
              "/run/netns tmpfs shared"|"/run/netns tmpfs shared,"*)
                echo "netns: /run/netns already shared"; exit 0;;
              "/run/netns tmpfs "*) ;;
              "/run tmpfs "*) /usr/bin/mount --rbind "$path" "$path";;
              *) echo "netns: unexpected backing mount: $state" >&2; exit 1;;
            esac;
            /usr/bin/mount --make-shared "$path";
            echo "netns: made /run/netns shared"'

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

    - name: Install only the Workhorse k3s mount drop-ins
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
            src: "{{ ETC }}/{{ workhorse_k3s_unit }}.d/{{ item }}.conf"
            dest: "{{ workhorse_dropin_dir }}/{{ item }}.conf"
            follow: false
            owner: root
            group: root
            mode: '0644'
          loop: "{{ SYSTEMD_DROPINS.keys() | list }}"
          notify: Reload systemd without restarting k3s

  handlers:
    - name: Reload systemd without restarting k3s
      become: true
      ansible.builtin.systemd_service:
        daemon_reload: true
