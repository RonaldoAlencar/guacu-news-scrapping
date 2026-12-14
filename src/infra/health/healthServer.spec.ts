import { Server } from "http";
import { AddressInfo } from "net";
import { collectHealth, startHealthServer } from "./healthServer";

describe("collectHealth", () => {
  it("is ok when every check passes", async () => {
    const snapshot = await collectHealth([
      { name: "mysql", check: async () => true },
      { name: "redis", check: async () => true },
    ]);
    expect(snapshot).toEqual({
      status: "ok",
      checks: { mysql: "ok", redis: "ok" },
    });
  });

  it("is degraded when a check fails or throws", async () => {
    const snapshot = await collectHealth([
      { name: "mysql", check: async () => true },
      { name: "redis", check: async () => false },
      {
        name: "evolution",
        check: async () => {
          throw new Error("down");
        },
      },
    ]);
    expect(snapshot.status).toBe("degraded");
    expect(snapshot.checks).toEqual({
      mysql: "ok",
      redis: "error",
      evolution: "error",
    });
  });
});

describe("Evolution webhook", () => {
  const logger = { logDebug: jest.fn(), logError: jest.fn(), logInfo: jest.fn(), logWarning: jest.fn() };
  let server: Server;
  let base: string;
  const received: unknown[] = [];

  async function start(token: string): Promise<void> {
    received.length = 0;
    server = startHealthServer(0, logger, [], (body) => received.push(body), token);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const post = (path: string, body = "{\"event\":\"x\"}", headers: Record<string, string> = {}) =>
    fetch(`${base}${path}`, { method: "POST", body, headers });

  it("is off (404) when no token is configured", async () => {
    await start("");
    expect((await post("/webhook/evolution")).status).toBe(404);
    expect(received).toHaveLength(0);
  });

  it("rejects a missing or wrong token", async () => {
    await start("segredo");
    expect((await post("/webhook/evolution")).status).toBe(401);
    expect((await post("/webhook/evolution?token=errado")).status).toBe(401);
    expect(received).toHaveLength(0);
  });

  it("accepts the token in the query string or in the header", async () => {
    await start("segredo");
    expect((await post("/webhook/evolution/messages?token=segredo")).status).toBe(200);
    expect((await post("/webhook/evolution", "{}", { "X-Webhook-Token": "segredo" })).status).toBe(200);
    expect(received).toEqual([{ event: "x" }, {}]);
  });

  it("refuses bodies over 1 MB", async () => {
    await start("segredo");
    const status = await post("/webhook/evolution?token=segredo", "x".repeat(2 * 1024 * 1024))
      .then((response) => response.status)
      .catch(() => 413);
    expect(status).toBe(413);
    expect(received).toHaveLength(0);
  });

  it("does not expose the health check behind the token", async () => {
    await start("segredo");
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });
});
