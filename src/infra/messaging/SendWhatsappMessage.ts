import axios from "axios";
import HTTPRequests from "../../domain/adapters/HTTPRequests";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";
import SendMessage from "../../domain/adapters/SendMessage";
import { AppConfig } from "../config/env";
import { sleep } from "../../utils/formatDate";
import AckHub from "./AckHub";
import {
  evolutionMessageKey,
  isWhatsappAcked,
  isWhatsappRejected,
  statusFromEvolutionPayload,
  WhatsappAckError,
} from "./whatsappAck";

export default class SendWhatsappMessage implements SendMessage {
  private requireAck = true;

  constructor(
    private readonly httpRequests: HTTPRequests,
    private readonly logger: LoggerAdapter,
    private readonly config: AppConfig["whatsapp"],
    private readonly maxAttempts = 3,
    private readonly ackTimeoutMs = 20000,
    private readonly ackPollMs = 1000,
    private readonly ackHub?: AckHub,
  ) {}

  setRequireAck(requireAck: boolean): void {
    this.requireAck = requireAck;
  }

  async send(message: string): Promise<void> {
    await this.request(`${this.config.apiUrl}/send/text`, { text: message }, "text");
  }

  /**
   * Sends the message as an image caption. If the media send fails to be
   * accepted, falls back to a plain text message so the news is never lost.
   */
  async sendMedia(message: string, imageUrl: string): Promise<void> {
    try {
      await this.request(
        `${this.config.apiUrl}/send/media`,
        { url: imageUrl, type: "image", caption: message, fileName: "noticia.jpg" },
        "media",
      );
    } catch (error: unknown) {
      if (error instanceof WhatsappAckError) {
        throw error;
      }
      this.logger.logWarning(
        `WhatsApp media send failed (${imageUrl}); falling back to text: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await this.send(message);
    }
  }

  private async request(url: string, body: Record<string, unknown>, kind: string): Promise<void> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        this.logger.logInfo(
          `Sending ${kind} message to whatsapp instance=${this.config.instanceName} number=${this.config.groupId} (attempt ${attempt})`,
        );
        const payload = await this.httpRequests.post(
          url,
          {
            number: this.config.groupId,
            ...body,
          },
          { headers: this.headers() },
        );
        await this.confirmDelivery(payload);
        return;
      } catch (error: unknown) {
        lastError = error;
        if (error instanceof WhatsappAckError) {
          throw error;
        }
        const details = axios.isAxiosError(error)
          ? `${error.message} ${JSON.stringify(error.response?.data ?? {})}`
          : error instanceof Error
            ? error.message
            : String(error);
        this.logger.logError(`WhatsApp ${kind} send failed: ${details}`);
        if (attempt < this.maxAttempts) {
          await sleep(1000 * attempt);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  private headers(): Record<string, string> {
    return {
      Apikey: this.config.apiKey,
      apikey: this.config.apiKey,
    };
  }

  private async confirmDelivery(payload: unknown): Promise<void> {
    const key = evolutionMessageKey(payload);
    if (!key) {
      throw new WhatsappAckError("Evolution sendText did not return a message id");
    }

    const initialStatus = statusFromEvolutionPayload(payload);
    if (isWhatsappRejected(initialStatus)) {
      throw new WhatsappAckError(`WhatsApp rejected message ${key.id}`);
    }
    if (isWhatsappAcked(initialStatus)) {
      return;
    }
    if (!this.requireAck) {
      this.logger.logWarning(`WhatsApp ACK not required; accepting message ${key.id}`);
      return;
    }

    const remoteJid = key.remoteJid ?? this.config.groupId;
    try {
      await Promise.race(
        [
          this.pollAck(key.id, remoteJid),
          this.ackHub ? this.ackHub.waitForAck(key.id, this.ackTimeoutMs) : undefined,
        ].filter(Boolean) as Promise<void>[],
      );
    } catch {
      throw new WhatsappAckError(
        `WhatsApp did not acknowledge message ${key.id} (status=${String(initialStatus ?? "PENDING")})`,
      );
    }
    this.logger.logInfo(`WhatsApp acknowledged message ${key.id}`);
  }

  private async pollAck(messageId: string, remoteJid: string): Promise<void> {
    const deadline = Date.now() + this.ackTimeoutMs;
    let lastStatus: unknown = "PENDING";

    while (Date.now() < deadline) {
      if (this.ackHub?.hasAcked(messageId)) {
        return;
      }
      await sleep(this.ackPollMs);
      const status = await this.lookupStatus(messageId, remoteJid);
      if (status != null) {
        lastStatus = status;
      }
      if (isWhatsappRejected(lastStatus)) {
        throw new WhatsappAckError(`WhatsApp rejected message ${messageId}`);
      }
      if (isWhatsappAcked(lastStatus)) {
        return;
      }
    }

    throw new WhatsappAckError(
      `WhatsApp did not acknowledge message ${messageId} (status=${String(lastStatus)})`,
    );
  }

  private async lookupStatus(messageId: string, remoteJid: string): Promise<unknown> {
    const instance = this.config.instanceName;
    const lookups: Array<{ url: string; body: unknown }> = [
      {
        url: `${this.config.apiUrl}/chat/findMessages/${instance}`,
        body: { where: { key: { id: messageId, remoteJid, fromMe: true } }, limit: 1 },
      },
      {
        url: `${this.config.apiUrl}/chat/findStatusMessage/${instance}`,
        body: { where: { id: messageId, remoteJid, fromMe: true }, limit: 1 },
      },
    ];

    for (const lookup of lookups) {
      try {
        const payload = await this.httpRequests.post(lookup.url, lookup.body, {
          headers: this.headers(),
        });
        const status = statusFromEvolutionPayload(payload);
        if (status !== undefined) {
          return status;
        }
      } catch {
        // Evolution may not have persisted the row yet.
      }
    }

    return undefined;
  }
}
