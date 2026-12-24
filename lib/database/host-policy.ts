import dns from "node:dns/promises";
import net from "node:net";

export interface ResolvedHostAddress {
  address: string;
  family: 4 | 6;
}

export interface ResolvedHost {
  host: string;
  pinnedAddress: string;
  pinnedFamily: 4 | 6;
  addresses: ResolvedHostAddress[];
}

const BLOCKED_METADATA_HOSTNAMES = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "instance-data",
  "instance-data.ec2.internal",
  "100.100.100.200",
]);

// IPv4 networks that must never be reachable by default from user-supplied
// connection hosts. 169.254.169.254 (cloud metadata) and 100.100.100.200 are
// additionally treated as always-blocked metadata endpoints.
const BLOCKED_IPV4_RANGES: [string, number, string][] = [
  ["0.0.0.0", 8, "unspecified"],
  ["10.0.0.0", 8, "private"],
  ["100.64.0.0", 10, "carrier-grade NAT"],
  ["127.0.0.0", 8, "loopback"],
  ["169.254.0.0", 16, "link-local"],
  ["172.16.0.0", 12, "private"],
  ["192.0.0.0", 24, "IETF protocol assignments"],
  ["192.0.2.0", 24, "documentation"],
  ["192.168.0.0", 16, "private"],
  ["198.18.0.0", 15, "benchmarking"],
  ["198.51.100.0", 24, "documentation"],
  ["203.0.113.0", 24, "documentation"],
  ["224.0.0.0", 4, "multicast"],
  ["240.0.0.0", 4, "reserved"],
];

const ALWAYS_BLOCKED_IPV4 = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "100.100.100.200",
]);

// IPv6 ranges. IPv4-mapped addresses (::ffff:0:0/96) are unwrapped and checked
// against the IPv4 rules above.
const BLOCKED_IPV6_RANGES: [string, number, string][] = [
  ["::1", 128, "loopback"],
  ["::", 128, "unspecified"],
  ["::", 96, "IPv4-compatible"],
  ["64:ff9b::", 96, "NAT64"],
  ["2001:db8::", 32, "documentation"],
  ["2002::", 16, "6to4"],
  ["fc00::", 7, "unique local"],
  ["fe80::", 10, "link-local"],
  ["fec0::", 10, "site-local"],
  ["ff00::", 8, "multicast"],
];

const ALWAYS_BLOCKED_IPV6_RANGES: [string, number][] = [["fd00:ec2::254", 128]];

function parseIPv4(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    value = value * 256 + n;
  }
  return value >>> 0;
}

function ipv4ToBigInt(ip: string): bigint | null {
  const n = parseIPv4(ip);
  return n === null ? null : BigInt(n);
}

function parseIPv6Hextets(raw: string): number[] | null {
  let ip = raw.toLowerCase();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  if (!ip || ip.includes("%")) return null;

  // Embedded IPv4 suffix (e.g. ::ffff:127.0.0.1)
  let ipv4Tail: number[] | null = null;
  if (ip.includes(".")) {
    const lastColon = ip.lastIndexOf(":");
    if (lastColon < 0) return null;
    const v4 = parseIPv4(ip.slice(lastColon + 1));
    if (v4 === null) return null;
    ipv4Tail = [(v4 >>> 16) & 0xffff, v4 & 0xffff];
    ip = ip.slice(0, lastColon + 1).replace(/:$/, "");
    if (ip.endsWith(":")) ip += ":";
  }

  const doubleIndex = ip.indexOf("::");
  if (doubleIndex !== -1 && ip.indexOf("::", doubleIndex + 2) !== -1) return null;
  const hasCompression = doubleIndex !== -1;
  const headRaw = hasCompression ? ip.slice(0, doubleIndex) : ip;
  const tailRaw = hasCompression ? ip.slice(doubleIndex + 2) : "";
  const splitPart = (part: string): string[] => (part === "" ? [] : part.split(":"));

  const head = splitPart(headRaw);
  const tail = splitPart(tailRaw);
  if (head.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  if (tail.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;

  const headNums = head.map((h) => parseInt(h, 16));
  const tailNums = tail.map((h) => parseInt(h, 16));
  const consumed = headNums.length + tailNums.length;
  const totalNeeded = 8 - (ipv4Tail ? ipv4Tail.length : 0);

  if (!hasCompression) {
    if (consumed !== totalNeeded) return null;
    return [...headNums, ...tailNums, ...(ipv4Tail ?? [])];
  }

  if (consumed > totalNeeded) return null;
  const zeros = new Array(totalNeeded - consumed).fill(0);
  return [...headNums, ...zeros, ...tailNums, ...(ipv4Tail ?? [])];
}

function ipv6ToBigInt(ip: string): bigint | null {
  const hextets = parseIPv6Hextets(ip);
  if (hextets?.length !== 8) return null;
  let value = BigInt(0);
  const shift = BigInt(16);
  for (const h of hextets) {
    value = (value << shift) | BigInt(h);
  }
  return value;
}

function ipv4MappedToIpv4(ip: string): string | null {
  const hextets = parseIPv6Hextets(ip);
  if (hextets?.length !== 8) return null;
  const mapped = hextets.slice(0, 5).every((h) => h === 0) && hextets[5] === 0xffff;
  if (!mapped) return null;
  const hi = hextets[6];
  const lo = hextets[7];
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function inIpv4Range(ip: string, network: string, prefix: number): boolean {
  const value = ipv4ToBigInt(ip);
  const base = ipv4ToBigInt(network);
  if (value === null || base === null) return false;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (Number(value) & mask) === (Number(base) & mask);
}

function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
}

function getAllowedHosts(): Set<string> {
  return new Set(
    (process.env.ALLOWED_DB_HOSTS ?? "")
      .split(",")
      .map((h) => normalizeHost(h))
      .filter(Boolean),
  );
}

export function isMetadataHostname(host: string): boolean {
  return BLOCKED_METADATA_HOSTNAMES.has(normalizeHost(host));
}

interface IpClassification {
  blocked: boolean;
  alwaysBlocked: boolean;
  reason: string;
  canonical: string;
}

export function classifyIpAddress(address: string): IpClassification | null {
  const normalized = address.trim().toLowerCase();
  const v4Direct = net.isIP(normalized);
  if (v4Direct === 4) {
    if (ALWAYS_BLOCKED_IPV4.has(normalized)) {
      return {
        blocked: true,
        alwaysBlocked: true,
        reason: "cloud metadata endpoint",
        canonical: normalized,
      };
    }
    for (const [network, prefix, reason] of BLOCKED_IPV4_RANGES) {
      if (inIpv4Range(normalized, network, prefix)) {
        return { blocked: true, alwaysBlocked: false, reason, canonical: normalized };
      }
    }
    return {
      blocked: false,
      alwaysBlocked: false,
      reason: "public",
      canonical: normalized,
    };
  }

  if (v4Direct === 6 || parseIPv6Hextets(normalized)) {
    const mapped = ipv4MappedToIpv4(normalized);
    if (mapped) {
      const inner = classifyIpAddress(mapped);
      return inner ? { ...inner, canonical: normalized } : null;
    }
    const canonical = normalized;
    // Check IPv6 rule ranges; normalize via the parser so non-canonical forms match.
    const value = ipv6ToBigInt(canonical);
    if (value === null) return null;
    for (const [network, prefix] of ALWAYS_BLOCKED_IPV6_RANGES) {
      const base = ipv6ToBigInt(network);
      if (base === null) continue;
      const shift = BigInt(128 - prefix);
      if (value >> shift === base >> shift) {
        return {
          blocked: true,
          alwaysBlocked: true,
          reason: "cloud metadata endpoint",
          canonical,
        };
      }
    }
    for (const [network, prefix, reason] of BLOCKED_IPV6_RANGES) {
      const base = ipv6ToBigInt(network);
      if (base === null) continue;
      const shift = BigInt(128 - prefix);
      if (value >> shift === base >> shift) {
        return { blocked: true, alwaysBlocked: false, reason, canonical };
      }
    }
    return { blocked: false, alwaysBlocked: false, reason: "public", canonical };
  }

  return null;
}

function assertHostString(host: string): string {
  const normalized = normalizeHost(host);
  if (!normalized) throw new Error("Database host is required.");
  if (normalized.length > 255) throw new Error("Database host is too long.");
  if (/[\s/\\?#@,]/.test(normalized))
    throw new Error("Database host contains invalid characters.");
  return normalized;
}

function isExplicitlyAllowed(host: string, allowedHosts = getAllowedHosts()): boolean {
  return allowedHosts.has(host);
}

function enforceProductionAllowlist(host: string, isAuthenticated = false): void {
  if (process.env.NODE_ENV !== "production") return;
  const allowedHosts = getAllowedHosts();
  if (allowedHosts.has(host)) return;
  if (process.env.ALLOW_ANY_DB_HOST === "true") {
    if (isAuthenticated) return;
    throw new Error(
      `Unauthorized: arbitrary database hosts via ALLOW_ANY_DB_HOST=true are blocked in production without authentication. Add "${host}" to ALLOWED_DB_HOSTS.`,
    );
  }
  throw new Error(
    `Host "${host}" is not in ALLOWED_DB_HOSTS. Set ALLOWED_DB_HOSTS to permit remote hosts.`,
  );
}

function assertAddressAllowed(
  address: string,
  host: string,
  options?: { allowedHosts?: Set<string>; skipProductionAllowlist?: boolean },
): void {
  const classification = classifyIpAddress(address);
  if (!classification) {
    throw new Error(
      `Resolved address "${address}" for host "${host}" is not a valid IP address.`,
    );
  }
  const allowedHosts = options?.allowedHosts ?? getAllowedHosts();
  if (classification.alwaysBlocked) {
    throw new Error(
      `Connections to cloud metadata endpoints are blocked (${host} -> ${address}).`,
    );
  }
  const explicitlyAllowed =
    isExplicitlyAllowed(host, allowedHosts) || isExplicitlyAllowed(address, allowedHosts);
  if (classification.blocked && !explicitlyAllowed) {
    throw new Error(
      `Connections to ${classification.reason} address ranges are blocked by default (${host} -> ${address}). Add the host or address to ALLOWED_DB_HOSTS to permit it explicitly.`,
    );
  }
  if (!options?.skipProductionAllowlist) {
    enforceProductionAllowlist(host);
  }
}

/**
 * Synchronous validation for literal IPs, metadata hostnames, and host string
 * sanity. Hostnames still require resolveAndValidateHost() before connecting
 * so DNS answers can be validated and pinned.
 */
export function validateHostPolicy(host: string): void {
  const normalized = assertHostString(host);
  if (isMetadataHostname(normalized)) {
    throw new Error("Connections to cloud metadata endpoints are blocked.");
  }
  if (normalized === "localhost") {
    if (!isExplicitlyAllowed(normalized)) {
      throw new Error(
        `Connections to loopback address ranges are blocked by default (localhost). Add the host to ALLOWED_DB_HOSTS to permit it explicitly.`,
      );
    }
    enforceProductionAllowlist(normalized);
    return;
  }
  if (net.isIP(normalized)) {
    assertAddressAllowed(normalized, normalized);
    return;
  }
  enforceProductionAllowlist(normalized);
}

type LookupAll = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<Array<{ address: string; family: number }>>;

export async function resolveAndValidateHost(
  host: string,
  lookup: LookupAll = (name, options) => dns.lookup(name, options),
): Promise<ResolvedHost> {
  const normalized = assertHostString(host);
  if (isMetadataHostname(normalized)) {
    throw new Error("Connections to cloud metadata endpoints are blocked.");
  }

  const literalFamily = net.isIP(normalized);
  if (literalFamily === 4 || literalFamily === 6) {
    assertAddressAllowed(normalized, normalized);
    return {
      host: normalized,
      pinnedAddress: normalized,
      pinnedFamily: literalFamily,
      addresses: [{ address: normalized, family: literalFamily }],
    };
  }

  if (normalized === "localhost" && !isExplicitlyAllowed(normalized)) {
    throw new Error(
      `Connections to loopback address ranges are blocked by default (localhost). Add the host to ALLOWED_DB_HOSTS to permit it explicitly.`,
    );
  }

  enforceProductionAllowlist(normalized);

  let results: Array<{ address: string; family: number }>;
  try {
    results = await lookup(normalized, { all: true, verbatim: true });
  } catch {
    throw new Error(`Unable to resolve database host "${host}".`);
  }
  if (!results || results.length === 0) {
    throw new Error(`Unable to resolve database host "${host}".`);
  }

  const allowedHosts = getAllowedHosts();
  const addresses: ResolvedHostAddress[] = [];
  for (const entry of results) {
    const family = entry.family === 6 ? 6 : 4;
    if (net.isIP(entry.address) !== family) {
      throw new Error(`DNS returned an invalid IPv${family} address for host "${host}".`);
    }
    assertAddressAllowed(entry.address, normalized, {
      allowedHosts,
      skipProductionAllowlist: true,
    });
    addresses.push({ address: entry.address, family });
  }

  // Pin one validated address so a later DNS change (rebinding) cannot redirect
  // the connection. Prefer IPv4 when both families are returned.
  const chosen = addresses.find((a) => a.family === 4) ?? addresses[0];
  return {
    host: normalized,
    pinnedAddress: chosen.address,
    pinnedFamily: chosen.family,
    addresses,
  };
}
