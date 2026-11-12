---
# noctalia-greeter-dm.etc.pb -- image/site wiring: greetd + the Noctalia
# greeter as THE display manager, replacing sddm via Debian's
# display-manager.service alias mechanism (both units carry
# [Install] Alias=display-manager.service; disabling sddm drops its alias,
# enabling greetd recreates it pointed at greetd.service).
#
# Scope and order: run AFTER noctalia-greeter.src.pb (guarded below -- the
# greeter binary and Debian greetd's _greetd account must exist). This is
# the automation the greeter playbook deliberately excludes: that playbook
# installs; THIS one is the explicit, named cutover. In the mkosi image
# line it is the last desktop-stack entry (mkosi.src.pb provision lists).
# On a live host, running this playbook IS the deliberate seat cutover --
# arrange it from a TTY/ssh (doc/noctalia/README.md section 4 still owns
# the general runbook).
#
# Debian-specific decisions recorded here (verified on forky 2026-11-12,
# QEMU rehearsal usb-greeter2-20261112, probe failures=0):
#   * vt = 7, not upstream's printed vt = 1: Debian's greetd.service has
#     After/Conflicts=getty@tty7 while getty@tty1 is enabled (sddm's unit
#     conflicts tty1; greetd's does not) -- vt 7 is the Debian-coherent
#     seat and avoids a getty@tty1 fight.
#   * user = _greetd (Debian greetd sysusers line), NOT upstream's
#     hardcoded "greeter"; the /etc/tmpfiles.d override below carries it
#     (upstream ships greeter:greeter and documents this override site).
#   * NO upstream PAM patch on Debian: /etc/pam.d/greetd includes
#     common-session, which already carries pam_systemd.so (the greeter
#     gets its logind session -- verified: session c1 of _greetd, class
#     greeter, DRM access via logind). The upstream patch script skips
#     Debian anyway because its module search misses the multiarch path.
#   * The upstream setup script still runs (idempotent): state dir
#     /var/lib/noctalia-greeter 0750 _greetd, default greeter.toml via
#     apply-appearance --setup-system. Its printed config.toml block is
#     NOT used (vt divergence above); the copy task below owns the file.
#   * sddm stays installed (KDE pkgset) but inert: nothing aliases it.
- hosts: all
  gather_facts: False
  tasks:
  - name: locate the greeter session wrapper
    stat: path=/usr/bin/noctalia-greeter-session
    register: greeter_session
  - name: resolve Debian greetd's greeter account
    command: getent passwd _greetd
    register: greeter_account
    changed_when: false
  - name: refuse to wire the DM before the greeter exists
    assert:
      that:
        - greeter_session.stat.exists
        - greeter_account.rc == 0
      fail_msg: >-
        noctalia-greeter.src.pb must run first: /usr/bin/noctalia-greeter-session
        and Debian greetd's _greetd account are prerequisites.
  - name: greetd config (packaged conffile replaced; ansible backs up first change)
    copy:
      dest: /etc/greetd/config.toml
      mode: "0644"
      owner: root
      group: root
      backup: yes
      content: |
        # managed by compfuzor noctalia-greeter-dm.etc.pb -- vt=7/_greetd
        # rationale in that playbook's header. Backup of the packaged
        # conffile sits beside this file as config.toml.* (first change).
        [terminal]
        vt = 7

        [default_session]
        command = "/usr/bin/noctalia-greeter-session"
        user = "_greetd"
  - name: upstream system setup (state dir + default greeter.toml; idempotent)
    command: env GREETER_USER=_greetd /usr/share/noctalia-greeter/setup_greeter_system.sh
    changed_when: false
  - name: tmpfiles override for Debian's _greetd account
    copy:
      dest: /etc/tmpfiles.d/noctalia-greeter.conf
      mode: "0644"
      owner: root
      group: root
      content: |
        # Overrides /usr/lib/tmpfiles.d/noctalia-greeter.conf (hardcoded
        # greeter:greeter) for Debian greetd's _greetd account.
        # noctalia-greeter-dm.etc.pb; upstream documents this override site
        # in data/tmpfiles.d/noctalia-greeter.conf.
        d /var/lib/noctalia-greeter 0750 _greetd _greetd -
  - name: display-manager alias off sddm (offline-safe; convergent)
    command: systemctl --root=/ disable sddm.service
    changed_when: false
  - name: display-manager alias onto greetd (offline-safe; convergent)
    command: systemctl --root=/ enable greetd.service
    changed_when: false
  - name: verify the seat alias resolves to greetd
    stat: path=/etc/systemd/system/display-manager.service follow=false
    register: dm_alias
  - assert:
      that:
        - dm_alias.stat.islnk
        - dm_alias.stat.lnk_target is match('.*greetd\.service$')
      success_msg: display-manager.service wired to greetd
      fail_msg: >-
        expected /etc/systemd/system/display-manager.service -> greetd.service
        after enable; inspect systemctl --root enable output.
