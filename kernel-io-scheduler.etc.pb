---
- hosts: all
  gather_facts: false
  vars:
    TYPE: kernel-io-scheduler
    IO_SCHEDULER: mq-deadline
    # Set false when installing persistent policy into an offline OS tree.
    IO_SCHEDULER_ACTIVATE: true
    ENV_LIST: [IO_SCHEDULER]
    STATUSES:
      - name: status-io-scheduler.sh
        exit2: error
    BINS:
      - name: status-io-scheduler.sh
        raw: true
    FILES:
      - name: scheduler.conf
        mode: "0644"
        content: "{{ IO_SCHEDULER }}\n"
      - name: apply.sh
        copyDir: true
        mode: "0755"
    # No UDEV_TRIGGERS: apply.sh writes the selected queues directly rather
    # than replaying unrelated disk-add rules for devices already attached.
    UDEV_RULES:
      - name: 90-compfuzor-io-scheduler.rules
        content: |
          # Managed by kernel-io-scheduler.etc.pb.
          ACTION=="add", SUBSYSTEM=="block", ENV{DEVTYPE}=="disk", KERNEL=="nvme[0-9]*n[0-9]*|sd[a-z]*", TEST=="queue/scheduler", ATTR{queue/scheduler}="{{ IO_SCHEDULER }}"
    _io_scheduler_system: >-
      {{ not (USERMODE | default(false) | bool) and not (KERNEL_BYPASS | default(false) | bool) }}

  tasks:
    - name: Validate I/O scheduler policy
      ansible.builtin.assert:
        that: IO_SCHEDULER in ['mq-deadline', 'none', 'kyber', 'bfq']
        fail_msg: "IO_SCHEDULER must be mq-deadline, none, kyber, or bfq"

    - import_tasks: tasks/compfuzor.includes

    # KERNEL_PARAMS cannot do this: Linux ignores elevator=. KERNEL_SYSFS
    # applies fixed paths through tmpfiles; udev covers boot and hotplug.
    - name: Publish the scheduler rule through the udev subsystem
      when:
        - _io_scheduler_system | bool
        - not ansible_check_mode
        - not (FS_BYPASS | default(false) | bool)
        - not (DIR_BYPASS | default(false) | bool)
        - not (BINS_BYPASS | default(false) | bool)
        - not (LINKS_BYPASS | default(false) | bool)
        - not (UDEV_BYPASS | default(false) | bool)
      block:
        - name: Publish the staged udev rule
          ansible.builtin.command:
            argv: [bash, "{{ BINS_DIR }}/install-udev.sh"]
          register: _io_scheduler_publish
          changed_when: _io_scheduler_publish.stdout_lines | select('match', '^(created|replaced|switched)') | list | length > 0

        - name: Reload udev rules without retriggering devices
          ansible.builtin.command:
            argv: [bash, "{{ BINS_DIR }}/apply-udev.sh"]
          changed_when: false
          when: IO_SCHEDULER_ACTIVATE | bool

    - name: Apply the scheduler to currently attached NVMe and sd disks
      ansible.builtin.script:
        cmd: "files/kernel-io-scheduler/apply.sh --scheduler {{ IO_SCHEDULER | quote }}"
      become: true
      register: _io_scheduler_apply
      changed_when: "' -> ' in _io_scheduler_apply.stdout"
      when:
        - _io_scheduler_system | bool
        - IO_SCHEDULER_ACTIVATE | bool
        - not ansible_check_mode
        - not (FS_BYPASS | default(false) | bool)
        - not (DIR_BYPASS | default(false) | bool)
        - not (BINS_BYPASS | default(false) | bool)
        - not (BINS_RUN_BYPASS | default(false) | bool)
