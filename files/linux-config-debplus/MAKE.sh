#!/bin/sh
# Pinned kernel package recipe: linux 7.3 development snapshot.
#
# Pin: commit 551c722f40809618230001baccf219193e22fc5a ("Merge tag
# 'rtc-7.3-fixes'", 2026-09-29), 37 commits past release baseline tag
# v7.3-rc5 (72d3fcf802c45d00b300f25b848a93c3a2bd7c7e). Do not substitute a
# moving ref (FETCH_HEAD, HEAD) for the pin.
#
# Usage, from any cwd:  MAKE.sh [SOURCE-TREE]
#
# SOURCE-TREE defaults to /usr/local/src/linux (user-managed). Two accepted
# source forms:
#
# - git checkout: its physical toplevel must BE SOURCE-TREE (no parent-repo
#   discovery) and HEAD must be the pin. Uncommitted files matching
#   HOTFIX_ALLOW are allowed but declared loudly on stderr: the artifact is
#   then base-pin + hotfix, NOT pristine or bit-reproducible. Any other
#   uncommitted change refuses the run. The default allowance is anchored to
#   exactly the four files of the carried AMD patch:
#       drivers/gpu/drm/amd/amdgpu/amdgpu.h
#       drivers/gpu/drm/amd/amdgpu/amdgpu_drv.c
#       drivers/gpu/drm/amd/pm/amdgpu_pm.c
#       drivers/gpu/drm/amd/pm/swsmu/amdgpu_smu.c
#   Override with HOTFIX_ALLOW=<anchored ERE> (grep -E, matched against the
#   porcelain path); note an empty value falls back to this default.
#
# - plain export: must carry a .debplus-source-revision file whose content
#   is the pin. The marker asserts the export's declared base revision
#   only; it is NOT a proof of tree content. Create it explicitly when
#   exporting a verified pin:
#       git -C /usr/local/src/linux archive <pin> | tar -x -C <dir>
#       echo <pin> > <dir>/.debplus-source-revision
#
# Both forms are additionally guarded by the tree's kernelversion.
#
# Pin override (declaration, not relaxation):
#
#   DEBPLUS_PIN=<tag|ref|hash>
#       Build a different verified base without editing this recipe. The
#       value resolves once, at invocation time, so prefer tags or hashes
#       over moving refs. Verification still applies to the resolved
#       commit: a git tree's HEAD must equal it exactly, an export's
#       .debplus-source-revision must match it verbatim (a full 40-char
#       hash; refs cannot be resolved without a git repository), and the
#       tree's kernelversion must agree with the override commit's Makefile
#       (warn-and-trust only in the unverifiable export case). Baked-pin
#       constants that no longer apply (date cross-check) warn instead of
#       failing. SOURCE_DATE_EPOCH/KBUILD_BUILD_TIMESTAMP derive from the
#       override commit when it is reachable; an export override has no
#       source for them, so that build is not timestamp-reproducible.
#
#   DEBPLUS_PKGVERSION=<version>
#       Explicit package identity. Otherwise an override derives it from
#       the tree: "<kernelversion>-1" for a final release, or
#       "<kernelversion with -rc as ~rc>+gitYYYYMMDD.<hash12>-1" for a
#       pre-release. A post-release commit without an -rc suffix cannot be
#       distinguished from the release itself by version alone; pass
#       DEBPLUS_PKGVERSION explicitly when that distinction matters.
set -eu

PIN_COMMIT=551c722f40809618230001baccf219193e22fc5a
PIN_TAG=v7.3-rc5
PIN_EPOCH=1790733261
PIN_ISO=2026-09-29T18:54:21-07:00
PIN_KERNELVERSION=7.3.0-rc5
PIN_PKGVERSION=7.3.0~rc5+git20260929.551c722f4080-1
HOTFIX_ALLOW="${HOTFIX_ALLOW:-^drivers/gpu/drm/amd/(amdgpu/(amdgpu\.h|amdgpu_drv\.c)|pm/(amdgpu_pm\.c|swsmu/amdgpu_smu\.c))$}"

die() { echo "MAKE.sh: $*" >&2; exit 1; }
warn() { echo "MAKE.sh: WARNING: $*" >&2; }

[ $# -le 1 ] || die "usage: MAKE.sh [SOURCE-TREE] (got $# arguments)"

SRC="$(readlink -f "${1:-/usr/local/src/linux}")"
override=

if [ -e "$SRC/.git" ]; then
	[ "$(git -C "$SRC" rev-parse --show-toplevel)" = "$SRC" ] ||
		die "$SRC is not the physical root of its git checkout"
	if [ -n "${DEBPLUS_PIN:-}" ]; then
		resolved="$(git -C "$SRC" rev-parse "$DEBPLUS_PIN^{commit}")" ||
			die "DEBPLUS_PIN '$DEBPLUS_PIN' does not resolve to a commit in $SRC"
		if [ "$resolved" != "$PIN_COMMIT" ]; then
			override=1
			warn "DEBPLUS_PIN '$DEBPLUS_PIN' resolves to $resolved; baked pin $PIN_COMMIT ($PIN_TAG + fixes) and its constants are not used"
		fi
		PIN_COMMIT="$resolved"
	fi
	git -C "$SRC" cat-file -e "$PIN_COMMIT^{commit}" ||
		die "$SRC lacks pinned commit $PIN_COMMIT"
	head_now="$(git -C "$SRC" rev-parse HEAD)"
	if [ "$head_now" != "$PIN_COMMIT" ]; then
		if [ -n "${DEBPLUS_PIN:-}" ]; then
			die "$SRC HEAD is not pinned snapshot $PIN_COMMIT (DEBPLUS_PIN '$DEBPLUS_PIN')"
		fi
		die "$SRC HEAD is not pinned snapshot $PIN_COMMIT ($PIN_TAG + fixes); run against a clean verified-pin export instead, or declare DEBPLUS_PIN=<tag|ref|hash>"
	fi
	# Expected uncommitted hotfix files are allowed but declared; anything
	# else refuses rather than being silently built in or dropped. A git
	# status failure refuses too: never assume a pristine tree.
	dirty="$(git -C "$SRC" status --porcelain)" ||
		die "$SRC: git status failed; refusing to assume a pristine tree"
	if [ -n "$dirty" ]; then
		paths="$(printf '%s\n' "$dirty" | cut -c4-)"
		other="$(printf '%s\n' "$paths" | grep -Ev "$HOTFIX_ALLOW" || true)"
		if [ -n "$other" ]; then
			echo "MAKE.sh: $SRC has uncommitted changes outside the hotfix allowance:" >&2
			printf '%s\n' "$other" >&2
			die "commit, stash, or remove them; they will not be silently built in or dropped"
		fi
		allowed_n="$(printf '%s\n' "$paths" | grep -Ec "$HOTFIX_ALLOW" || true)"
		echo "MAKE.sh: NOTE: $SRC is base pin $PIN_COMMIT plus $allowed_n uncommitted hotfix file(s) (HOTFIX_ALLOW); artifact is NOT pristine/reproducible" >&2
	fi
	SOURCE_DATE_EPOCH="$(git -C "$SRC" show -s --format=%ct "$PIN_COMMIT")"
	KBUILD_BUILD_TIMESTAMP="$(git -C "$SRC" show -s --format=%cI "$PIN_COMMIT")"
	if [ -z "$override" ]; then
		[ "$SOURCE_DATE_EPOCH" = "$PIN_EPOCH" ] ||
			die "pin date constants stale for $PIN_COMMIT"
	fi
else
	[ -f "$SRC/.debplus-source-revision" ] ||
		die "unmarked export: plain exports need .debplus-source-revision == $PIN_COMMIT; create it only when exporting a verified pin (see header)"
	rev="$(tr -d ' \t\n\r' < "$SRC/.debplus-source-revision")"
	if [ -n "${DEBPLUS_PIN:-}" ] && [ "$DEBPLUS_PIN" != "$PIN_COMMIT" ]; then
		override=1
		warn "export with DEBPLUS_PIN '$DEBPLUS_PIN': refs cannot be resolved without a git repository; the export marker must match it verbatim"
		[ "$rev" = "$DEBPLUS_PIN" ] ||
			die "export declares base revision '$rev', but DEBPLUS_PIN is '$DEBPLUS_PIN'"
		PIN_COMMIT="$DEBPLUS_PIN"
		warn "SOURCE_DATE_EPOCH/KBUILD_BUILD_TIMESTAMP cannot be derived from an export override; the build will not be timestamp-reproducible"
	else
		[ "$rev" = "$PIN_COMMIT" ] ||
			die "export declares base revision '$rev', not pinned $PIN_COMMIT"
		SOURCE_DATE_EPOCH="$PIN_EPOCH"
		KBUILD_BUILD_TIMESTAMP="$PIN_ISO"
	fi
fi
tree_kv="$(make -s -C "$SRC" kernelversion)"
if [ -n "$override" ]; then
	if [ -e "$SRC/.git" ]; then
		pin_kv="$(git -C "$SRC" show "$PIN_COMMIT":Makefile | awk -F' *= *' '$1=="VERSION"{v=$2}$1=="PATCHLEVEL"{p=$2}$1=="SUBLEVEL"{s=$2}$1=="EXTRAVERSION"{e=$2}END{printf "%s.%s.%s%s\n", v, p, s, e}')"
		[ "$tree_kv" = "$pin_kv" ] ||
			die "$SRC kernelversion '$tree_kv' does not match DEBPLUS_PIN commit $PIN_COMMIT ('$pin_kv')"
	else
		warn "kernelversion '$tree_kv' cannot be verified against DEBPLUS_PIN in an export; trusting the tree"
	fi
else
	[ "$tree_kv" = "$PIN_KERNELVERSION" ] ||
		die "$SRC is not kernel $PIN_KERNELVERSION (pin mismatch)"
fi

if [ -n "${DEBPLUS_PKGVERSION:-}" ]; then
	[ -n "$override" ] || warn "DEBPLUS_PKGVERSION overrides the baked package identity without changing the pin"
	PKGVERSION="$DEBPLUS_PKGVERSION"
elif [ -z "$override" ]; then
	PKGVERSION="$PIN_PKGVERSION"
else
	case "$tree_kv" in
	*-rc*)
		[ -n "${SOURCE_DATE_EPOCH:-}" ] ||
			die "pre-release '$tree_kv' needs commit metadata for '+git' identity; set DEBPLUS_PKGVERSION explicitly"
		short="$(git -C "$SRC" rev-parse --short=12 "$PIN_COMMIT")"
		PKGVERSION="$(printf '%s\n' "$tree_kv" | sed 's/-rc/~rc/')+git$(date -u -d "@$SOURCE_DATE_EPOCH" +%Y%m%d).$short-1"
		;;
	*)
		PKGVERSION="$tree_kv-1"
		;;
	esac
	warn "derived KDEB_PKGVERSION=$PKGVERSION from DEBPLUS_PIN (an override build is a separate package identity; do not present it as the baked pin)"
fi
if [ -n "${SOURCE_DATE_EPOCH:-}" ]; then export SOURCE_DATE_EPOCH; fi
if [ -n "${KBUILD_BUILD_TIMESTAMP:-}" ]; then export KBUILD_BUILD_TIMESTAMP; fi
export KBUILD_BUILD_USER=rektide KBUILD_BUILD_HOST=workhorse
export DPKG_DEB_COMPRESSOR_TYPE=xz
export DPKG_DEB_COMPRESSOR_LEVEL=9
export DPKG_DEB_THREADS_MAX=12
export KDEB_CHANGELOG_DIST=unstable

cd "$SRC"
make \
  -j12 \
  LLVM=1 \
  LOCALVERSION=-debplus.1 \
  KDEB_SOURCENAME=linux-debplus \
  KDEB_PKGVERSION="$PKGVERSION" \
  KDEB_CHANGELOG_DIST=unstable \
  bindeb-pkg
