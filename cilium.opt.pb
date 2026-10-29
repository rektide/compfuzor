---
- hosts: all
  vars:
    TYPE: cilium
    INSTANCE: main
    # https://raw.githubusercontent.com/cilium/cilium-cli/main/stable.txt
    version: v0.20.2
    arch: "{{ 'arm64' if ansible_architecture == 'aarch64' else '' }}{{ 'amd64' if ansible_architecture == 'x86_64' else '' }}"
    TGZ: https://github.com/cilium/cilium-cli/releases/download/{{version}}/cilium-linux-{{arch}}.tar.gz
    TGZ_STRIP_COMPONENTS: 0
    # Explicit mapping row with a template dest (the polytoken pattern): a
    # bare string row derives dest from basename(url), and template fragments
    # in that derived name never expand -- the checksum lands as a literal
    # "cilium-linux-{{arch}}.tar.gz.sha256sum" and the data contract records
    # the same literal. A dest beginning with "{{" passes through raw and
    # expands fully at consumption.
    GET_URLS:
      - url: "{{TGZ}}.sha256sum"
        dest: "{{SRC}}/{{TGZ|basename}}.sha256sum"
    BINS:
      - link: "{{DIR}}/cilium"
        dest: "cilium"
        global: True
        delay: postRun
  tasks:
    - import_tasks: tasks/compfuzor.includes

