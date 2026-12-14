import { lookup } from "dns/promises";
import { isIP } from "net";

type Resolver = (hostname: string) => Promise<string[]>;

const defaultResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true })).map((entry) => entry.address);

function isPrivateIPv4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/** True for loopback, LAN, link-local, CGNAT (Tailscale) and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    return isPrivateIPv4(ip);
  }
  const value = ip.toLowerCase();
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) {
    return isPrivateIPv4(mapped[1]);
  }
  return (
    value === "::" ||
    value === "::1" ||
    value.startsWith("fc") ||
    value.startsWith("fd") ||
    value.startsWith("fe8") ||
    value.startsWith("fe9") ||
    value.startsWith("fea") ||
    value.startsWith("feb") ||
    value.startsWith("ff")
  );
}

/**
 * The image URL comes from third-party pages and the Evolution API downloads it from
 * inside the homelab, so a hostile page could point it at an internal service (SSRF).
 * Only public http(s) hosts are accepted.
 */
export async function isSafeImageUrl(url: string, resolve: Resolver = defaultResolver): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIP(hostname)) {
    return !isPrivateAddress(hostname);
  }
  // Single-label names ("mysql", "evolution-go") and local suffixes are Docker/LAN hosts.
  if (!hostname.includes(".") || /\.(local|localhost|internal|lan|home|arpa)$/.test(hostname)) {
    return false;
  }
  try {
    const addresses = await resolve(hostname);
    return addresses.length > 0 && addresses.every((address) => !isPrivateAddress(address));
  } catch {
    return false;
  }
}
