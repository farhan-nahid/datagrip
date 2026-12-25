import net from "node:net";

interface CidrRange {
  family: 4 | 6;
  network: bigint;
  mask: bigint;
}

function parseIPv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

function parseIPv6Hextets(raw: string): number[] | null {
  let ip = raw.toLowerCase();
  if (ip.startsWith("[") && ip.endsWith("]")) {
    ip = ip.slice(1, -1);
  }
  if (!ip || ip.includes("%")) return null;

  let ipv4Tail: number[] | null = null;
  if (ip.includes(".")) {
    const lastColon = ip.lastIndexOf(":");
    if (lastColon < 0) return null;
    const v4 = parseIPv4ToBigInt(ip.slice(lastColon + 1));
    if (v4 === null) return null;
    const v4Num = Number(v4);
    ipv4Tail = [(v4Num >>> 16) & 0xffff, v4Num & 0xffff];
    ip = ip.slice(0, lastColon + 1).replace(/:$/, "");
    if (ip.endsWith(":")) ip += ":";
  }

  const doubleIndex = ip.indexOf("::");
  if (doubleIndex !== -1 && ip.indexOf("::", doubleIndex + 2) !== -1) {
    return null;
  }
  const hasCompression = doubleIndex !== -1;
  const headRaw = hasCompression ? ip.slice(0, doubleIndex) : ip;
  const tailRaw = hasCompression ? ip.slice(doubleIndex + 2) : "";
  const splitPart = (part: string): string[] => (part === "" ? [] : part.split(":"));

  const head = splitPart(headRaw);
  const tail = splitPart(tailRaw);
  if (head.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;
  if (tail.some((h) => !/^[0-9a-f]{1,4}$/.test(h))) return null;

  const headNums = head.map((h) => Number.parseInt(h, 16));
  const tailNums = tail.map((h) => Number.parseInt(h, 16));
  const consumed = headNums.length + tailNums.length;
  const totalNeeded = 8 - (ipv4Tail ? ipv4Tail.length : 0);

  if (hasCompression) {
    if (consumed >= totalNeeded) return null;
    const zeros = new Array<number>(totalNeeded - consumed).fill(0);
    return [...headNums, ...zeros, ...tailNums, ...(ipv4Tail ?? [])];
  }
  if (consumed !== totalNeeded) return null;
  return [...headNums, ...tailNums, ...(ipv4Tail ?? [])];
}

function parseIPv6ToBigInt(ip: string): bigint | null {
  const hextets = parseIPv6Hextets(ip);
  if (!hextets) return null;
  let value = 0n;
  for (const h of hextets) {
    value = (value << 16n) | BigInt(h);
  }
  return value;
}

function formatIPv4FromBigInt(value: bigint): string {
  const b1 = Number((value >> 24n) & 0xffn);
  const b2 = Number((value >> 16n) & 0xffn);
  const b3 = Number((value >> 8n) & 0xffn);
  const b4 = Number(value & 0xffn);
  return `${b1}.${b2}.${b3}.${b4}`;
}

function formatIPv6FromHextets(hextets: number[]): string {
  // Use canonical compressed representation via URL/net-compatible hex join,
  // or standard full lowercase hex groups if needed; Node's net.isIP accepts both,
  // and we normalize IPv4-mapped ::ffff:0:0/96 to IPv4 first.
  return hextets.map((h) => h.toString(16)).join(":");
}

/**
 * Normalizes a single IPv4 or IPv6 literal (unwrapping bracketed IPv6 and
 * IPv4-mapped IPv6 `::ffff:a.b.c.d`). Returns null for malformed values,
 * hostnames, ports, or zone IDs.
 */
export function parseAndNormalizeIp(raw: string | undefined | null): string | null {
  if (typeof raw !== "string") return null;
  let trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (/[\s,%]/.test(trimmed)) return null;

  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    trimmed = trimmed.slice(1, -1);
  }

  const v4 = parseIPv4ToBigInt(trimmed);
  if (v4 !== null) {
    return formatIPv4FromBigInt(v4);
  }

  const hextets = parseIPv6Hextets(trimmed);
  if (!hextets) return null;

  // Unwrap IPv4-mapped IPv6 (::ffff:0:0/96) to canonical IPv4
  const isV4Mapped =
    hextets[0] === 0 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    hextets[5] === 0xffff;
  if (isV4Mapped) {
    const v4Int = BigInt(((hextets[6] << 16) | hextets[7]) >>> 0);
    return formatIPv4FromBigInt(v4Int);
  }

  const formatted = formatIPv6FromHextets(hextets);
  return net.isIPv6(formatted) ? formatted : null;
}

function parseIpForCidr(ip: string): { family: 4 | 6; value: bigint } | null {
  const normalized = parseAndNormalizeIp(ip);
  if (!normalized) return null;
  const v4 = parseIPv4ToBigInt(normalized);
  if (v4 !== null) {
    return { family: 4, value: v4 };
  }
  const v6 = parseIPv6ToBigInt(normalized);
  if (v6 !== null) {
    return { family: 6, value: v6 };
  }
  return null;
}

export function parseTrustedProxyEntry(entry: string): CidrRange | null {
  const trimmed = entry.trim();
  if (!trimmed) return null;

  const slashIndex = trimmed.indexOf("/");
  if (slashIndex === -1) {
    const parsed = parseIpForCidr(trimmed);
    if (!parsed) return null;
    const bits = parsed.family === 4 ? 32 : 128;
    const mask = (1n << BigInt(bits)) - 1n;
    return {
      family: parsed.family,
      network: parsed.value & mask,
      mask,
    };
  }

  const ipPart = trimmed.slice(0, slashIndex);
  const prefixRaw = trimmed.slice(slashIndex + 1);
  if (!/^\d{1,3}$/.test(prefixRaw)) return null;
  const prefix = Number(prefixRaw);

  const parsed = parseIpForCidr(ipPart);
  if (!parsed) return null;
  const totalBits = parsed.family === 4 ? 32 : 128;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > totalBits) {
    return null;
  }

  const hostBits = BigInt(totalBits - prefix);
  const allOnes = (1n << BigInt(totalBits)) - 1n;
  const mask = prefix === 0 ? 0n : (allOnes << hostBits) & allOnes;
  return {
    family: parsed.family,
    network: parsed.value & mask,
    mask,
  };
}

export function isValidTrustedProxyList(rawList: string): boolean {
  const entries = rawList
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return entries.every((entry) => parseTrustedProxyEntry(entry) !== null);
}

export function getTrustedProxyRanges(
  rawList: string | undefined = process.env.DATAGRIP_TRUSTED_PROXIES,
): CidrRange[] {
  const effective = rawList === undefined ? "127.0.0.1,::1" : rawList;
  const entries = effective
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const ranges: CidrRange[] = [];
  for (const entry of entries) {
    const parsed = parseTrustedProxyEntry(entry);
    if (parsed) {
      ranges.push(parsed);
    }
  }
  return ranges;
}

export function isIpInTrustedProxies(
  ip: string | undefined | null,
  ranges: CidrRange[] = getTrustedProxyRanges(),
): boolean {
  const parsed = ip ? parseIpForCidr(ip) : null;
  if (!parsed || ranges.length === 0) return false;
  for (const range of ranges) {
    if (range.family !== parsed.family) continue;
    if ((parsed.value & range.mask) === range.network) {
      return true;
    }
  }
  return false;
}

export function isTrustedProxyEnabled(
  rawFlag: string | undefined = process.env.DATAGRIP_TRUST_PROXY,
): boolean {
  return rawFlag?.trim().toLowerCase() === "true";
}

/**
 * Returns true only when DATAGRIP_TRUST_PROXY=true AND the immediate peer
 * address is present and matches DATAGRIP_TRUSTED_PROXIES.
 */
export function isVerifiedTrustedProxy(
  remoteAddress: string | undefined | null,
  rawFlag: string | undefined = process.env.DATAGRIP_TRUST_PROXY,
  rawTrustedProxies: string | undefined = process.env.DATAGRIP_TRUSTED_PROXIES,
): boolean {
  if (!isTrustedProxyEnabled(rawFlag)) return false;
  if (!remoteAddress) return false;
  const ranges = getTrustedProxyRanges(rawTrustedProxies);
  return isIpInTrustedProxies(remoteAddress, ranges);
}

function parseForwardedForHeader(headerValue: string): string[] | null {
  if (!headerValue || headerValue.length > 2048) return null;
  const segments = headerValue.split(",");
  if (segments.length === 0 || segments.length > 32) return null;
  const parsed: string[] = [];
  for (const segment of segments) {
    const normalized = parseAndNormalizeIp(segment);
    if (!normalized) {
      // Reject the entire header if any hop is malformed to prevent parser confusion.
      return null;
    }
    parsed.push(normalized);
  }
  return parsed;
}

/**
 * Resolves the effective client IP for rate limiting.
 * Forwarded headers (X-Forwarded-For, X-Real-IP) are trusted ONLY when
 * DATAGRIP_TRUST_PROXY=true and `remoteAddress` matches DATAGRIP_TRUSTED_PROXIES.
 */
export function resolveClientIp(headers: Headers, remoteAddress?: string | null): string {
  const normalizedRemote = parseAndNormalizeIp(remoteAddress);

  if (!isVerifiedTrustedProxy(normalizedRemote)) {
    return normalizedRemote ?? "127.0.0.1";
  }

  const ranges = getTrustedProxyRanges();
  const xff = headers.get("x-forwarded-for");
  if (xff !== null) {
    const chain = parseForwardedForHeader(xff);
    if (chain && chain.length > 0) {
      // Walk right-to-left skipping trusted proxy hops to find the real client IP.
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        if (!isIpInTrustedProxies(chain[i], ranges)) {
          return chain[i];
        }
      }
      return chain[0];
    }
    return normalizedRemote ?? "127.0.0.1";
  }

  const realIp = headers.get("x-real-ip");
  if (realIp !== null) {
    const normalizedRealIp = parseAndNormalizeIp(realIp);
    if (normalizedRealIp) {
      return normalizedRealIp;
    }
  }

  return normalizedRemote ?? "127.0.0.1";
}

/**
 * Resolves `X-Forwarded-Proto` ONLY from a verified trusted proxy.
 * Rejects malformed or non-http(s) protocol values.
 */
export function resolveTrustedForwardedProto(
  headers: Headers,
  remoteAddress?: string | null,
): "http:" | "https:" | null {
  if (!isVerifiedTrustedProxy(remoteAddress)) {
    return null;
  }
  const raw = headers.get("x-forwarded-proto");
  if (!raw) return null;
  const parts = raw
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (part !== "http" && part !== "https") {
      return null;
    }
  }
  const effective = parts[parts.length - 1];
  return effective === "https" ? "https:" : "http:";
}
