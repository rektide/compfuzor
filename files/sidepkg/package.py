#!/usr/bin/env python3
"""sidepkg package helper — pacman artifact plumbing for assemble-sysext.

Deployed raw beside assemble-sysext.ts and invoked as
``python3 package.py <subcommand> ...``.

Subcommands:

  context  --config PATH
        Effective architecture and ordered repository server templates
        parsed from a pacman.conf (Include lines expanded).

  resolve  --db NAME=PATH [--db NAME=PATH ...] --ask SPEC [--ask SPEC ...]
        Resolve exact package asks against repository sync databases in
        the precedence order the --db flags are given. Reports exact
        hits, group matches, provider matches, and misses as JSON.
        Read-only; the local installed database is never consulted.

  pkginfo  --package PATH
        Parse .PKGINFO out of a package archive stream. Fails unless
        .PKGINFO arrives before any payload member.

  extract  --package PATH --dest DIR [filters]
        Stream a package archive into a fresh empty directory, staging
        only regular files and directories under usr/ or opt/, skipping
        archive metadata, and failing loudly on anything unsupported
        (other top-level roots, symlinks, hardlinks, device/fifo
        entries, noncanonical or colliding paths, builder-owned
        extension-release paths).

Design rules (doc/sidepkg/package-surgery0.gpt6a.md):
  - streaming; a decompressed archive is never buffered whole,
  - fail-closed member validation before any write,
  - race-resistant dir_fd / O_NOFOLLOW / O_EXCL writes under one root,
  - no ownership, xattr, ACL, capability, device, or set-id
    restoration; modes are normalized (0o755 for exec-bit-bearing
    files, 0o644 otherwise, 0o755 directories),
  - zstd archives decompress through a ``zstd -dc`` child so any
    Python >= 3.8 works; gzip, XZ and plain tar are handled natively.

Output: one JSON document on stdout. Exit 0 success, 1 failure (the
failure document carries an ``error`` member).
"""

import argparse
import errno
import glob as globmod
import hashlib
import json
import os
import platform
import re
import stat as stat_mod
import subprocess
import sys
import tarfile

MAX_PATH_BYTES = 1024
MAX_PKGINFO_BYTES = 1024 * 1024
METADATA_MEMBERS = {".PKGINFO", ".BUILDINFO", ".MTREE", ".INSTALL"}
PAYLOAD_ROOTS = {"usr", "opt"}
# The builder owns the extension's release identity; package content
# never overwrites it, and /usr/lib/os-release would break host
# detection (systemd refuses such extensions anyway).
OWNED_PREFIXES = ("usr/lib/extension-release.d/", "usr/lib/os-release")
ASK_RE = re.compile(r"^[A-Za-z0-9_+][A-Za-z0-9_.+@-]*$")


class HelperError(Exception):
    def __init__(self, message, **detail):
        super().__init__(message)
        self.detail = detail


def emit(obj):
    json.dump(obj, sys.stdout, indent=2, sort_keys=True)
    sys.stdout.write("\n")


def fail(message, **detail):
    doc = {"error": message}
    doc.update(detail)
    emit(doc)
    sys.stderr.write("package.py: %s\n" % message)
    sys.exit(1)


# ---------------------------------------------------------------- tar input

ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
GZIP_MAGIC = b"\x1f\x8b"


class ZstdPipe:
    """Decompress a file through a ``zstd -dc`` child; stream-friendly."""

    def __init__(self, path, zstd):
        self.path = path
        self.proc = subprocess.Popen(
            [zstd, "-dc", "--", path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

    def read(self, n=-1):
        return self.proc.stdout.read(n)

    def close(self):
        try:
            self.proc.stdout.close()
        except OSError:
            pass
        stderr = b""
        try:
            stderr = self.proc.stderr.read(4096)
        except OSError:
            pass
        try:
            self.proc.stderr.close()
        except OSError:
            pass
        code = self.proc.wait()
        if code != 0:
            raise HelperError(
                "zstd failed (exit %d) on %s: %s"
                % (code, self.path, stderr.decode("utf-8", "replace").strip())
            )


def open_tar_stream(path, zstd):
    """Open a (possibly compressed) tar as a non-seeking stream."""
    with open(path, "rb") as sniff:
        magic = sniff.read(4)
    if magic[:2] == GZIP_MAGIC:
        return tarfile.open(name=path, mode="r|gz"), None
    if magic == ZSTD_MAGIC:
        pipe = ZstdPipe(path, zstd)
        return tarfile.open(fileobj=pipe, mode="r|"), pipe
    # SteamOS's holo/jupiter databases are XZ-compressed, whereas the
    # Arch-mirror databases are gzip. Detect the standard formats by bytes,
    # not extension: all of these databases are named <repository>.db.
    return tarfile.open(name=path, mode="r|*"), None


def parse_blocks(text):
    """Parse repo-db ``%KEY%`` blocks into ``{key: [lines]}``."""
    fields = {}
    key = None
    for line in text.split("\n"):
        if len(line) > 2 and line.startswith("%") and line.endswith("%"):
            key = line[1:-1]
            fields.setdefault(key, [])
        elif key is not None and line != "":
            fields[key].append(line)
    return fields


def iter_repo_entries(path, zstd):
    """Yield ``(name, fields)`` per package in a repo sync database."""
    tar, pipe = open_tar_stream(path, zstd)
    pending = {}
    current_dir = None

    def flush(dirname, files):
        if dirname is None or "desc" not in files:
            return
        fields = parse_blocks(files["desc"].decode("utf-8", "replace"))
        for aux in ("depends",):
            if aux in files:
                for key, value in parse_blocks(
                    files[aux].decode("utf-8", "replace")
                ).items():
                    fields.setdefault(key, value)
        name = fields.get("NAME", [""])[0]
        if name:
            yield name, fields

    try:
        for member in tar:
            if not member.isfile():
                continue
            parts = member.name.split("/")
            if len(parts) != 2:
                continue
            dirname, base = parts
            if dirname in ("", "."):
                continue
            if dirname != current_dir:
                for entry in flush(current_dir, pending):
                    yield entry
                current_dir = dirname
                pending = {}
            pending[base] = tar.extractfile(member).read()
        for entry in flush(current_dir, pending):
            yield entry
    finally:
        tar.close()
        if pipe is not None:
            pipe.close()


# ------------------------------------------------------------------ context


def parse_pacman_conf(path):
    """Return ``(architecture, [(repo, [servers...])])`` honoring Includes."""
    arch = None
    repos = []
    servers_by_repo = {}

    def parse_file(filepath, section):
        # `section` threads through Includes: a mirrorlist included from
        # [extra] carries bare `Server =` lines that belong to [extra].
        nonlocal arch
        base = os.path.dirname(os.path.abspath(filepath))
        with open(filepath, "r", encoding="utf-8", errors="replace") as handle:
            for raw in handle:
                line = raw.strip()
                if not line or line.startswith("#") or line.startswith(";"):
                    continue
                if line.startswith("[") and line.endswith("]"):
                    section = line[1:-1]
                    if section != "options" and section not in servers_by_repo:
                        servers_by_repo[section] = []
                        repos.append(section)
                    continue
                if "=" not in line:
                    continue
                key, value = (part.strip() for part in line.split("=", 1))
                if key == "Server" and section and section != "options":
                    servers_by_repo[section].append(value)
                elif key == "Architecture" and section == "options":
                    arch = value
                elif key == "Include":
                    for token in value.split():
                        pattern = token if os.path.isabs(token) else os.path.join(base, token)
                        matches = sorted(globmod.glob(pattern))
                        for included in matches or [pattern]:
                            parse_file(included, section)

    parse_file(path, None)
    if not arch or arch.split()[0] == "auto":
        effective = platform.machine()
    else:
        effective = arch.split()[0]
    return effective, [(repo, servers_by_repo[repo]) for repo in repos]


def cmd_context(args):
    arch, repos = parse_pacman_conf(args.config)
    emit(
        {
            "arch": arch,
            "repos": [{"name": name, "servers": servers} for name, servers in repos],
        }
    )


# ------------------------------------------------------------------ resolve


def split_ask(spec):
    if "/" in spec:
        repo, _, name = spec.partition("/")
        if not repo or not name or "/" in name:
            return None
        if not ASK_RE.match(repo) or not ASK_RE.match(name):
            return None
        return {"spec": spec, "repo": repo, "name": name}
    if not ASK_RE.match(spec):
        return None
    return {"spec": spec, "repo": None, "name": spec}


def cmd_resolve(args):
    asks = []
    for spec in args.ask:
        ask = split_ask(spec)
        if ask is None:
            fail("invalid ask (expected name or repository/name): %r" % spec, spec=spec)
        asks.append(ask)

    repo_dbs = []
    for pair in args.db:
        name, _, dbpath = pair.partition("=")
        if not name or not dbpath:
            fail("invalid --db (expected NAME=PATH): %r" % pair)
        repo_dbs.append((name, dbpath))
    if not repo_dbs:
        fail("no repository databases supplied")

    name_to_repos = {}
    resolved = {}
    group_hits = {}
    provider_hits = {}
    ask_names = {a["name"] for a in asks}

    for repo, dbpath in repo_dbs:
        if not os.path.isfile(dbpath):
            fail("repository database missing: %s" % dbpath, repo=repo)
        try:
            for name, fields in iter_repo_entries(dbpath, args.zstd):
                name_to_repos.setdefault(name, []).append(repo)
                version = fields.get("VERSION", [""])[0]
                for group in fields.get("GROUPS", []):
                    if group in ask_names:
                        group_hits.setdefault(group, []).append(
                            {"repo": repo, "member": name, "version": version}
                        )
                for provision in fields.get("PROVIDES", []):
                    provided = re.split(r"[=<>]", provision)[0]
                    if provided in ask_names:
                        provider_hits.setdefault(provided, []).append(
                            {"repo": repo, "pkg": name, "version": version}
                        )
                matching = [
                    a["spec"]
                    for a in asks
                    if a["name"] == name
                    and (a["repo"] is None or a["repo"] == repo)
                    and a["spec"] not in resolved
                ]
                if not matching:
                    continue
                entry = {
                    "repo": repo,
                    "name": name,
                    "version": version,
                    "arch": fields.get("ARCH", [""])[0],
                    "base": fields.get("BASE", [name])[0],
                    "filename": fields.get("FILENAME", [""])[0],
                    "csize": int(fields["CSIZE"][0]) if fields.get("CSIZE") else None,
                    "isize": int(fields["ISIZE"][0]) if fields.get("ISIZE") else None,
                    "sha256": fields.get("SHA256SUM", [None])[0],
                    "pgpsig": fields.get("PGPSIG", [None])[0],
                    "desc": "\n".join(fields.get("DESC", [])) or None,
                    "licenses": fields.get("LICENSE", []),
                    "groups": fields.get("GROUPS", []),
                    "depends": fields.get("DEPENDS", []),
                    "optdepends": fields.get("OPTDEPENDS", []),
                    "checkdepends": fields.get("CHECKDEPENDS", []),
                    "provides": fields.get("PROVIDES", []),
                    "conflicts": fields.get("CONFLICTS", []),
                    "replaces": fields.get("REPLACES", []),
                }
                for spec in matching:
                    resolved[spec] = entry
        except HelperError as err:
            fail(str(err), db=dbpath)

    elsewhere = {}
    missing = []
    for ask in asks:
        if ask["spec"] in resolved:
            continue
        if ask["repo"] is not None:
            other = [r for r in name_to_repos.get(ask["name"], []) if r != ask["repo"]]
            if other:
                elsewhere[ask["spec"]] = other
        missing.append(ask["spec"])

    emit(
        {
            "resolved": resolved,
            "groupMatches": group_hits,
            "providerMatches": provider_hits,
            "elsewhere": elsewhere,
            "missing": missing,
        }
    )


# ------------------------------------------------------------------ pkginfo

PKGINFO_SINGLE = {"pkgname", "pkgver", "pkgbase", "pkgarch", "arch", "url", "packager"}
PKGINFO_MULTI = {
    "license",
    "depend",
    "optdepend",
    "makedepend",
    "checkdepend",
    "provides",
    "conflicts",
    "replaces",
    "groups",
    "xdata",
}


def parse_pkginfo(text):
    single = {}
    multi = {}
    for line in text.split("\n"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip()
        if key in PKGINFO_SINGLE:
            single[key] = value
        elif key in PKGINFO_MULTI:
            multi.setdefault(key, []).append(value)
    return single, multi


def canonical_member_name(raw):
    """Normalize a member name; return None when noncanonical or unsafe.

    Accepts any number of leading ``./`` (makepkg writes ``./usr/...``),
    exactly one trailing ``/`` on directories, and otherwise requires
    canonical relative POSIX with no empty, ``.`` or ``..`` segments.
    Returns ``''`` for the root directory member.
    """
    name = raw
    while name.startswith("./"):
        name = name[2:]
    is_dir = name.endswith("/")
    if is_dir:
        name = name[:-1]
    if name == "":
        return ""
    if "\\" in name or "\x00" in name:
        return None
    if len(name.encode("utf-8")) > MAX_PATH_BYTES:
        return None
    if any(seg in ("", ".", "..") for seg in name.split("/")):
        return None
    return name + "/" if is_dir else name


def cmd_pkginfo(args):
    tar, pipe = open_tar_stream(args.package, args.zstd)
    try:
        for member in tar:
            rel = canonical_member_name(member.name)
            if rel is None:
                fail(
                    "noncanonical member name in %s: %r" % (args.package, member.name),
                    kind="path",
                )
            if rel in METADATA_MEMBERS:
                if not member.isfile():
                    fail(
                        "metadata member %r is not a regular file" % rel,
                        kind="member-type",
                    )
                if rel == ".PKGINFO":
                    if member.size > MAX_PKGINFO_BYTES:
                        fail(
                            "oversized .PKGINFO member (%d bytes)" % member.size,
                            kind="pkginfo",
                        )
                    data = tar.extractfile(member)
                    single, multi = parse_pkginfo(
                        data.read(MAX_PKGINFO_BYTES + 1).decode("utf-8", "replace")
                    )
                    emit({"pkginfo": {"single": single, "multi": multi}})
                    return
                continue
            if rel != "":
                fail(
                    ".PKGINFO does not precede payload in %s (first payload "
                    "member %r)" % (args.package, rel),
                    kind="order",
                )
        fail("no .PKGINFO member found in %s" % args.package)
    finally:
        tar.close()
        if pipe is not None:
            pipe.close()


# ------------------------------------------------------------------ extract


def glob_to_regex(pattern):
    """Translate ``*``, ``**`` and ``?`` globs; other characters literal."""
    out = []
    i = 0
    while i < len(pattern):
        ch = pattern[i]
        if ch == "*":
            if pattern.startswith("**", i):
                out.append(".*")
                i += 2
            else:
                out.append("[^/]*")
                i += 1
        elif ch == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(ch))
            i += 1
    return re.compile("^" + "".join(out) + "$")


class Extractor:
    def __init__(self, args):
        self.dest = args.dest
        self.includes = [(pat, glob_to_regex(pat)) for pat in args.include]
        self.max_entries = args.max_entries
        self.max_total_bytes = args.max_total_bytes
        self.root_fd = None
        self.seen = set()
        self.files = []
        self.file_paths = set()
        self.dirs = set()
        self.total_bytes = 0
        self.entries = 0
        self.skipped = []
        self.skipped_count = 0
        self.metadata_seen = []
        self.install_scriptlet = False
        self.pkginfo = None

    # -- bookkeeping ------------------------------------------------------

    def note_entry(self):
        self.entries += 1
        if self.entries > self.max_entries:
            raise HelperError(
                "archive exceeds max entries (%d)" % self.max_entries, kind="limits"
            )

    def check_duplicate(self, rel, is_dir):
        leaf = rel.rstrip("/")
        if is_dir and leaf in self.dirs:
            return  # tolerate repeated directory entries
        if leaf in self.seen:
            if (is_dir and leaf in self.file_paths) or (not is_dir and leaf in self.dirs):
                raise HelperError(
                    "file/directory collision for path: %r" % leaf, kind="collision"
                )
            raise HelperError(
                "duplicate archive member path: %r" % leaf, kind="duplicate"
            )
        self.seen.add(leaf)
        if is_dir:
            self.dirs.add(leaf)
        else:
            self.file_paths.add(leaf)

    def skip(self, rel):
        self.skipped_count += 1
        if len(self.skipped) < 50:
            self.skipped.append(rel)

    # -- writing -----------------------------------------------------------

    def open_parent(self, segments):
        fd = os.dup(self.root_fd)
        for seg in segments[:-1]:
            try:
                os.mkdir(seg, 0o755, dir_fd=fd)
            except FileExistsError:
                pass
            except OSError as err:
                if err.errno in (errno.ENOTDIR, errno.ELOOP):
                    raise HelperError(
                        "parent path blocked by non-directory/symlink: %r in %r"
                        % (seg, "/".join(segments)),
                        kind="traversal",
                    )
                raise
            try:
                nxt = os.open(
                    seg, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd
                )
            except OSError as err:
                if err.errno in (errno.ENOTDIR, errno.ELOOP):
                    raise HelperError(
                        "parent path blocked by non-directory/symlink: %r in %r"
                        % (seg, "/".join(segments)),
                        kind="traversal",
                    )
                raise
            os.close(fd)
            fd = nxt
        return fd

    def stage_dir(self, rel):
        segments = rel.rstrip("/").split("/")
        if segments == [""]:
            return
        parent = self.open_parent(segments)
        try:
            try:
                os.mkdir(segments[-1], 0o755, dir_fd=parent)
            except FileExistsError:
                info = os.stat(segments[-1], dir_fd=parent, follow_symlinks=False)
                if not stat_mod.S_ISDIR(info.st_mode):
                    raise HelperError(
                        "directory path exists as non-directory: %r" % rel,
                        kind="collision",
                    )
        finally:
            os.close(parent)

    def stage_file(self, rel, member, tar):
        segments = rel.split("/")
        parent = self.open_parent(segments)
        try:
            executable = bool(member.mode & 0o111)
            mode = 0o755 if executable else 0o644
            try:
                fd = os.open(
                    segments[-1],
                    os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                    mode,
                    dir_fd=parent,
                )
            except FileExistsError:
                raise HelperError(
                    "refusing to overwrite existing path: %r" % rel, kind="collision"
                )
            digest = hashlib.sha256()
            size = 0
            with os.fdopen(fd, "wb") as out:
                src = tar.extractfile(member)
                if src is None:
                    raise HelperError("unreadable file member: %r" % rel)
                while True:
                    chunk = src.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    self.total_bytes += len(chunk)
                    if self.total_bytes > self.max_total_bytes:
                        raise HelperError(
                            "archive payload exceeds max total bytes (%d)"
                            % self.max_total_bytes,
                            kind="limits",
                        )
                    digest.update(chunk)
                    out.write(chunk)
        finally:
            os.close(parent)
        self.files.append(
            {"path": rel, "bytes": size, "sha256": digest.hexdigest(), "mode": mode}
        )

    # -- policy ------------------------------------------------------------

    def selected(self, rel):
        if not self.includes:
            return True
        for pattern, regex in self.includes:
            if regex.match(rel) or rel.startswith(pattern.rstrip("/") + "/"):
                return True
        # Licenses are always retained, even under narrow selection.
        if rel.startswith("usr/share/licenses/"):
            return True
        return False

    def check_owned(self, rel):
        for prefix in OWNED_PREFIXES:
            if rel == prefix.rstrip("/") or rel.startswith(prefix):
                raise HelperError(
                    "package ships builder-owned path %r; refusing" % rel,
                    kind="owned-path",
                )

    def check_expect(self, args, single):
        expect = [
            ("name", args.expect_name, single.get("pkgname")),
            ("version", args.expect_version, single.get("pkgver")),
            ("arch", args.expect_arch, single.get("pkgarch") or single.get("arch")),
        ]
        for label, wanted, got in expect:
            if wanted and got != wanted:
                raise HelperError(
                    ".PKGINFO %s=%r disagrees with repository metadata %r"
                    % (label, got, wanted),
                    kind="identity",
                )

    # -- driver ------------------------------------------------------------

    def run(self, args):
        if not os.path.isdir(self.dest):
            raise HelperError("destination is not a directory: %s" % self.dest)
        if os.listdir(self.dest):
            raise HelperError(
                "destination is not empty (staging goes into a fresh "
                "generation directory): %s" % self.dest,
                kind="dest",
            )
        self.root_fd = os.open(self.dest, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            self._stream(args)
        finally:
            os.close(self.root_fd)
            self.root_fd = None
        return {
            "pkginfo": self.pkginfo,
            "metadataSeen": self.metadata_seen,
            "installScriptlet": self.install_scriptlet,
            "files": self.files,
            "fileCount": len(self.files),
            "bytes": self.total_bytes,
            "skippedCount": self.skipped_count,
            "skippedSample": self.skipped,
            "licenses": [
                f["path"]
                for f in self.files
                if f["path"].startswith("usr/share/licenses/")
            ],
        }

    def _stream(self, args):
        tar, pipe = open_tar_stream(args.package, args.zstd)
        try:
            for member in tar:
                self.note_entry()
                rel = canonical_member_name(member.name)
                if rel is None:
                    raise HelperError(
                        "noncanonical or unsafe member name: %r" % member.name,
                        kind="path",
                    )
                if rel == "":
                    continue
                if member.isdir():
                    leaf = rel.rstrip("/")
                    top = leaf.split("/", 1)[0]
                    if top not in PAYLOAD_ROOTS:
                        raise HelperError(
                            "unsupported top-level payload root %r (directory "
                            "member %r); this builder stages only usr/ and "
                            "opt/ payloads" % (top, rel),
                            kind="top-level",
                        )
                    self.check_owned(leaf)
                    self.check_duplicate(rel, True)
                    if not self.selected(leaf):
                        self.skip(rel)
                        continue
                    self.stage_dir(rel)
                    continue
                if rel in METADATA_MEMBERS:
                    if not member.isfile():
                        raise HelperError(
                            "metadata member %r is not a regular file" % rel,
                            kind="member-type",
                        )
                    self.metadata_seen.append(rel)
                    if rel == ".INSTALL":
                        self.install_scriptlet = True
                    if rel == ".PKGINFO":
                        if member.size > MAX_PKGINFO_BYTES:
                            raise HelperError(
                                "oversized .PKGINFO member (%d bytes)"
                                % member.size,
                                kind="pkginfo",
                            )
                        data = tar.extractfile(member)
                        single, multi = parse_pkginfo(
                            data.read(MAX_PKGINFO_BYTES + 1).decode("utf-8", "replace")
                        )
                        self.pkginfo = {"single": single, "multi": multi}
                        self.check_expect(args, single)
                    continue
                if member.isfile():
                    if self.pkginfo is None:
                        raise HelperError(
                            "payload member %r precedes .PKGINFO" % rel, kind="order"
                        )
                    top = rel.split("/", 1)[0]
                    if top not in PAYLOAD_ROOTS:
                        raise HelperError(
                            "unsupported top-level payload root %r (member "
                            "%r); this builder stages only usr/ and opt/ "
                            "payloads" % (top, rel),
                            kind="top-level",
                        )
                    self.check_owned(rel)
                    self.check_duplicate(rel, False)
                    if not self.selected(rel):
                        self.skip(rel)
                        continue
                    self.stage_file(rel, member, tar)
                    continue
                kind = {
                    tarfile.SYMTYPE: "symlink",
                    tarfile.LNKTYPE: "hardlink",
                    tarfile.CHRTYPE: "character device",
                    tarfile.BLKTYPE: "block device",
                    tarfile.FIFOTYPE: "fifo",
                }.get(member.type, "type %r" % member.type)
                raise HelperError(
                    "unsupported member %s: %r (this builder stages regular "
                    "files and directories only)" % (kind, rel),
                    kind="member-type",
                )
        finally:
            tar.close()
            if pipe is not None:
                pipe.close()
        if self.pkginfo is None:
            raise HelperError("no .PKGINFO member found", kind="order")


def cmd_extract(args):
    extractor = Extractor(args)
    try:
        result = extractor.run(args)
    except HelperError as err:
        fail(str(err), **err.detail)
    emit(result)


# --------------------------------------------------------------------- main


def main(argv):
    parser = argparse.ArgumentParser(prog="package.py", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_ctx = sub.add_parser("context")
    p_ctx.add_argument("--config", required=True)
    p_ctx.set_defaults(func=cmd_context)

    p_res = sub.add_parser("resolve")
    p_res.add_argument("--db", action="append", default=[])
    p_res.add_argument("--ask", action="append", default=[])
    p_res.add_argument("--zstd", default="zstd")
    p_res.set_defaults(func=cmd_resolve)

    p_info = sub.add_parser("pkginfo")
    p_info.add_argument("--package", required=True)
    p_info.add_argument("--zstd", default="zstd")
    p_info.set_defaults(func=cmd_pkginfo)

    p_ext = sub.add_parser("extract")
    p_ext.add_argument("--package", required=True)
    p_ext.add_argument("--dest", required=True)
    p_ext.add_argument("--include", action="append", default=[])
    p_ext.add_argument("--expect-name")
    p_ext.add_argument("--expect-version")
    p_ext.add_argument("--expect-arch")
    p_ext.add_argument("--max-entries", type=int, default=262144)
    p_ext.add_argument("--max-total-bytes", type=int, default=8 * 1024 * 1024 * 1024)
    p_ext.add_argument("--zstd", default="zstd")
    p_ext.set_defaults(func=cmd_extract)

    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main(sys.argv[1:])
