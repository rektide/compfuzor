export function mirrorOf(snapshot: string, proxy: string): string {
  return `${proxy ? "http" : "https"}://${snapshot ? "snapshot.debian.org" : "deb.debian.org"}`;
}

export type Archives = Record<"debian" | "debian-debug" | "debian-security", string>;

export function archivesOf(snapshot: string, mirror: string): Archives {
  // With the rolling mirror mkosi 27.1 uses the Debian URLs for debug and security.
  return {
    debian: snapshot ? `${mirror}/archive/debian/${snapshot}` : `${mirror}/debian`,
    "debian-debug": snapshot
      ? `${mirror}/archive/debian-debug/${snapshot}`
      : "http://deb.debian.org/debian-debug",
    "debian-security": snapshot
      ? `${mirror}/archive/debian-security/${snapshot}`
      : "http://deb.debian.org/debian-security",
  };
}

export function inreleaseHash(text: string, path: string): string {
  const start = text.indexOf("SHA256:\n");
  if (start < 0) throw new Error("InRelease lists no SHA256 hashes");
  for (const line of text.slice(start + "SHA256:\n".length).split(/\r?\n/)) {
    if (line && !/^\s/.test(line)) break; // next field, or the signature block
    const [digest, , file] = line.trim().split(/\s+/);
    if (file === path) return digest;
  }
  throw new Error(`InRelease does not list ${path}`);
}

const digit = (c: string): boolean => /^[0-9]$/.test(c);
function order(c: string): number {
  if (!c || digit(c)) return 0;
  if (c === "~") return -1;
  return /^[a-z]$/i.test(c) ? c.charCodeAt(0) : c.charCodeAt(0) + 256;
}

function comparePart(a: string, b: string): number {
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    while ((i < a.length && !digit(a[i])) || (j < b.length && !digit(b[j]))) {
      const diff = order(a[i] ?? "") - order(b[j] ?? "");
      if (diff) return diff;
      i++;
      j++;
    }
    while (a[i] === "0") i++;
    while (b[j] === "0") j++;
    let first = 0;
    while (i < a.length && j < b.length && digit(a[i]) && digit(b[j])) {
      if (!first) first = a.charCodeAt(i) - b.charCodeAt(j);
      i++;
      j++;
    }
    if (i < a.length && digit(a[i])) return 1;
    if (j < b.length && digit(b[j])) return -1;
    if (first) return first;
  }
  return 0;
}

function versionParts(version: string): [bigint, string, string] {
  const prefix = /^([0-9]+):/.exec(version);
  const rest = prefix ? version.slice(prefix[0].length) : version;
  const last = rest.lastIndexOf("-");
  return [
    prefix ? BigInt(prefix[1]) : 0n,
    last < 0 ? rest : rest.slice(0, last),
    last < 0 ? "" : rest.slice(last + 1),
  ];
}

/** Debian Policy 5.6.12; dpkg is the referee in the fixtures. */
export function compareVersions(a: string, b: string): number {
  const [ea, ua, ra] = versionParts(a),
    [eb, ub, rb] = versionParts(b);
  return ea === eb ? Math.sign(comparePart(ua, ub) || comparePart(ra, rb)) : ea > eb ? 1 : -1;
}

export const KERNEL_FLAVOR: string = "+deb13-amd64";
const KERNEL = /^linux-image-[0-9][0-9A-Za-z.+-]*\+deb13-amd64$/;
export type PackageRow = [name: string, version: string, path: string, digest: string];

export function kernelImages(packages: string): PackageRow[] {
  const images: PackageRow[] = [];
  let row: Record<string, string> = {};
  // Flush the final stanza even when it ends without a newline.
  for (const line of `${packages}\n`.split(/\r?\n/)) {
    if (!line.trim()) {
      if (KERNEL.test(row.Package)) {
        const { Package: name, Version: version, Filename: path, SHA256: digest } = row;
        if (!version || !path || !digest) throw new Error(`Incomplete Packages entry: ${name}`);
        images.push([name, version, path, digest]);
      }
      row = {};
    } else {
      const field = /^(Package|Version|Filename|SHA256): (.*)$/.exec(line);
      if (field) row[field[1]] = field[2];
    }
  }
  if (!images.length)
    throw new Error(`the index lists no default amd64 kernel image (${KERNEL_FLAVOR})`);
  return images.sort(
    (a, b) => compareVersions(b[1], a[1]) || (b[0] > a[0] ? 1 : b[0] < a[0] ? -1 : 0),
  );
}
