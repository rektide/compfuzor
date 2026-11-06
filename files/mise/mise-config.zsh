# Select this deployment's config root before zim-mise activates in either
# shell mode. An explicit MISE_CONFIG_DIR remains authoritative for
# caller-selected contexts; the rendered default is mise's canonical config.
export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
