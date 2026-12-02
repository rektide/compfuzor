#!/bin/sh
# Find this generation even when called through an external symlink.
set -eu
self=$(/usr/bin/realpath -e -- "$0")
toolkit=${self%/bin/seedctl}
unset NODE_OPTIONS NODE_PATH NODE_COMPILE_CACHE
exec "$toolkit/runtime/bin/node" "$toolkit/seedctl/cli.ts" "$@"
