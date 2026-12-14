import {
  evolutionMessageKey,
  isWhatsappAcked,
  isWhatsappRejected,
  statusFromEvolutionPayload,
  updatesFromEvolutionWebhook,
} from "./whatsappAck";

describe("whatsappAck", () => {
  it("treats SERVER_ACK and later states as confirmed", () => {
    expect(isWhatsappAcked("PENDING")).toBe(false);
    expect(isWhatsappAcked(1)).toBe(false);
    expect(isWhatsappAcked("SERVER_ACK")).toBe(true);
    expect(isWhatsappAcked("DELIVERY_ACK")).toBe(true);
    expect(isWhatsappAcked(2)).toBe(true);
    expect(isWhatsappAcked("READ")).toBe(true);
  });

  it("detects WhatsApp rejection", () => {
    expect(isWhatsappRejected("ERROR")).toBe(true);
    expect(isWhatsappRejected(0)).toBe(true);
    expect(isWhatsappRejected("PENDING")).toBe(false);
  });

  it("reads the message key from sendText payloads", () => {
    expect(
      evolutionMessageKey({
        key: { id: "3EB0ABC", remoteJid: "120363@g.us", fromMe: true },
        status: "PENDING",
      }),
    ).toEqual({ id: "3EB0ABC", remoteJid: "120363@g.us" });
  });

  it("reads the key and the server ACK from Evolution Go payloads", () => {
    const payload = { message: "success", data: { Info: { ID: "3EB0GO", Chat: "120363@g.us" } } };
    expect(evolutionMessageKey(payload)).toEqual({ id: "3EB0GO", remoteJid: "120363@g.us" });
    expect(statusFromEvolutionPayload(payload)).toBe("SERVER_ACK");
  });

  it("reads status from nested Evolution records", () => {
    expect(statusFromEvolutionPayload({ status: "PENDING" })).toBe("PENDING");
    expect(
      statusFromEvolutionPayload({
        messages: { records: [{ key: { id: "1" }, status: "SERVER_ACK" }] },
      }),
    ).toBe("SERVER_ACK");
  });

  it("reads ACK updates from Evolution webhooks", () => {
    expect(
      updatesFromEvolutionWebhook({
        event: "messages.update",
        data: { key: { id: "3EB0ABC" }, status: "SERVER_ACK" },
      }),
    ).toEqual([{ id: "3EB0ABC", status: "SERVER_ACK" }]);
    expect(
      updatesFromEvolutionWebhook({
        event: "messages.update",
        data: [{ key: { id: "3EB0NUM" }, update: { status: 2 } }],
      }),
    ).toEqual([{ id: "3EB0NUM", status: 2 }]);
  });
});
