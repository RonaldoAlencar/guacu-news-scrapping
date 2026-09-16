import AckHub from "./AckHub";

describe("AckHub", () => {
  it("resolves waiters when an ACK arrives", async () => {
    const hub = new AckHub();
    const pending = hub.waitForAck("3EB0ABC", 200);
    hub.notify("3EB0ABC", "SERVER_ACK");
    await expect(pending).resolves.toBeUndefined();
    expect(hub.hasAcked("3EB0ABC")).toBe(true);
  });

  it("times out when no ACK arrives", async () => {
    const hub = new AckHub();
    await expect(hub.waitForAck("3EB0PEND", 20)).rejects.toThrow(/timeout/);
  });
});
