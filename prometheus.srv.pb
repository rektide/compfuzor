---
- hosts: all
  vars:
    TYPE: prometheus
    INSTANCE: main
    SYSTEMD_EXEC: "{{prometheus_dir}}/prometheus -config.file={{ETC}}/prometheus.yml $ARGS"
    ENV:
      ARGS: ""
    ETC_FILES:
    - prometheus.yml.d/00-global
    - prometheus.yml.d/rules.d/00-rules
    - prometheus.yml.d/scrapes.d/00-scrapes
    prometheus_dir: "{{SRCS_DIR}}/prometheus-git/prometheus"
    scrape_configs:
    - job_name: prometheus
      static_configs:
      - targets:
        - 'localhost:9090'
    - job_name: node
      static_configs:
      - targets:
        - 'localhost:9100'
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "srv"
  - set_fact: yaml_indent=2 yaml_special=item
  - template: src="files/_yaml" dest="{{ETC}}/prometheus.yml.d/scrapes.d/50-{{item.job_name}}"
    with_items: "{{scrape_configs}}"
  - include_tasks: tasks/systemd.thunk.tasks
    vars:
      service: "{{SYSTEMD_SERVICE}}"
