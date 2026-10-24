import HTTPRequests from "../../domain/adapters/HTTPRequests";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";
import AckHub from "./AckHub";
import SendWhatsappMessage from "./SendWhatsappMessage";
import { WhatsappAckError } from "./whatsappAck";

describe("SendWhatsappMessage", () => {
  const config = {
    groupId: "120363@g.us",
    instanceName: "guacu",
    apiKey: "secret",
    apiUrl: "https://evolution.example.com",
    webhookUrl: "",
  };

  const logger: LoggerAdapter = {
    logDebug: jest.fn(),
    logError: jest.fn(),
    logInfo: jest.fn(),
    logWarning: jest.fn(),
  };

  const headers = { headers: { Apikey: "secret", apikey: "secret" } };

  it("posts text to Evolution sendText with Apikey header and waits for ACK", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest
        .fn()
        .mockResolvedValueOnce({
          key: { id: "3EB0ABC", remoteJid: "120363@g.us", fromMe: true },
          status: "PENDING",
        })
        .mockResolvedValueOnce({
          messages: { records: [{ status: "SERVER_ACK" }] },
        }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 50, 5);

    await sender.send("📰 teste");

    expect(http.post).toHaveBeenCalledWith(
      "https://evolution.example.com/send/text",
      { number: "120363@g.us", text: "📰 teste" },
      headers,
    );
    expect(http.post).toHaveBeenCalledWith(
      "https://evolution.example.com/chat/findMessages/guacu",
      { where: { key: { id: "3EB0ABC", remoteJid: "120363@g.us", fromMe: true } }, limit: 1 },
      headers,
    );
  });

  it("accepts sendText when Evolution already returns SERVER_ACK", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockResolvedValue({
        key: { id: "3EB0DEF", remoteJid: "120363@g.us", fromMe: true },
        status: "SERVER_ACK",
      }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 50, 5);

    await sender.send("📰 teste");

    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it("accepts the Evolution Go response without polling", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockResolvedValue({
        message: "success",
        data: { Info: { ID: "3EB0GO", Chat: "120363@g.us", IsFromMe: true } },
      }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 50, 5);

    await sender.send("📰 teste");

    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it("confirms PENDING send when the webhook reports SERVER_ACK", async () => {
    const hub = new AckHub();
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockResolvedValue({
        key: { id: "3EB0ABC", remoteJid: "120363@g.us", fromMe: true },
        status: "PENDING",
      }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 200, 20, hub);
    const sending = sender.send("📰 teste");
    await new Promise((resolve) => setTimeout(resolve, 30));
    hub.notify("3EB0ABC", "SERVER_ACK");
    await sending;
  });

  it("does not mark success when the message stays PENDING", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockResolvedValue({
        key: { id: "3EB0PEND", remoteJid: "120363@g.us", fromMe: true },
        status: "PENDING",
      }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 30, 5);

    await expect(sender.send("📰 teste")).rejects.toBeInstanceOf(WhatsappAckError);
    expect((http.post as jest.Mock).mock.calls.length).toBeGreaterThan(1);
  });

  it("posts the news as an image caption when the item has a picture", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockResolvedValue({
        key: { id: "3EB0IMG", remoteJid: "120363@g.us", fromMe: true },
        status: "SERVER_ACK",
      }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 50, 5);

    if (!sender.sendMedia) {
      throw new Error("sendMedia missing");
    }
    await sender.sendMedia("📰 *titulo*", "https://site/foto.jpg");

    expect(http.post).toHaveBeenCalledWith(
      "https://evolution.example.com/send/media",
      {
        number: "120363@g.us",
        url: "https://site/foto.jpg",
        type: "image",
        caption: "📰 *titulo*",
        fileName: "noticia.jpg",
      },
      headers,
    );
  });

  it("falls back to a text message when the media send fails", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest
        .fn()
        .mockRejectedValueOnce(new Error("media download failed"))
        .mockResolvedValueOnce({
          key: { id: "3EB0TXT", remoteJid: "120363@g.us", fromMe: true },
          status: "SERVER_ACK",
        }),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 1, 50, 5);

    await sender.sendMedia?.("📰 *titulo*", "https://site/foto.jpg");

    expect(http.post).toHaveBeenLastCalledWith(
      "https://evolution.example.com/send/text",
      { number: "120363@g.us", text: "📰 *titulo*" },
      headers,
    );
  });

  it("retries network errors and then throws", async () => {
    const http: HTTPRequests = {
      get: jest.fn(),
      post: jest.fn().mockRejectedValue(new Error("network")),
    };
    const sender = new SendWhatsappMessage(http, logger, config, 2, 50, 5);

    await expect(sender.send("falha")).rejects.toThrow("network");
    expect(http.post).toHaveBeenCalledTimes(2);
  });
});
