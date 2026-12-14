import { isPrivateAddress, isSafeImageUrl } from "./safeImageUrl";

const publicDns = async () => ["200.147.3.157"];

describe("isPrivateAddress", () => {
  it.each(["127.0.0.1", "10.0.0.5", "172.20.0.1", "192.168.15.200", "169.254.169.254", "100.64.198.11", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:192.168.0.1"])(
    "flags %s",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );

  it.each(["8.8.8.8", "200.147.3.157", "172.32.0.1", "2804:14c::1"])("accepts %s", (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});

describe("isSafeImageUrl", () => {
  it("accepts public http(s) images", async () => {
    await expect(isSafeImageUrl("https://s2.glbimg.com/foto.jpg", publicDns)).resolves.toBe(true);
    await expect(isSafeImageUrl("http://oregional.net/foto.jpg", publicDns)).resolves.toBe(true);
  });

  it("rejects other protocols, credentials and broken URLs", async () => {
    await expect(isSafeImageUrl("file:///etc/passwd", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("ftp://site.com/a.jpg", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("https://user:pass@site.com/a.jpg", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("nao e url", publicDns)).resolves.toBe(false);
  });

  it("rejects internal IPs and Docker/LAN names", async () => {
    await expect(isSafeImageUrl("http://192.168.15.200:4000/x", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("http://[::1]/x", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("http://mysql:3306/", publicDns)).resolves.toBe(false);
    await expect(isSafeImageUrl("http://homelab.local/x.jpg", publicDns)).resolves.toBe(false);
  });

  it("rejects public names that resolve to private addresses", async () => {
    await expect(isSafeImageUrl("https://evil.example.com/a.jpg", async () => ["10.0.0.1"])).resolves.toBe(false);
    await expect(
      isSafeImageUrl("https://evil.example.com/a.jpg", async () => ["8.8.8.8", "127.0.0.1"]),
    ).resolves.toBe(false);
  });

  it("rejects names that do not resolve", async () => {
    await expect(
      isSafeImageUrl("https://nao-existe.example.com/a.jpg", async () => {
        throw new Error("ENOTFOUND");
      }),
    ).resolves.toBe(false);
  });
});
