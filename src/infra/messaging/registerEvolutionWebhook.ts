import axios from "axios";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";
import { AppConfig } from "../config/env";

export async function registerEvolutionWebhook(
  config: AppConfig["whatsapp"],
  logger: LoggerAdapter,
): Promise<boolean> {
  if (!config.webhookUrl) {
    logger.logWarning("WHATSAPP_WEBHOOK_URL is empty; WhatsApp ACK will not be required");
    return false;
  }

  const url = `${config.apiUrl}/webhook/set/${config.instanceName}`;
  const headers = { apikey: config.apiKey, Apikey: config.apiKey };
  const payloads = [
    {
      enabled: true,
      url: config.webhookUrl,
      webhookByEvents: false,
      webhookBase64: false,
      events: ["MESSAGES_UPDATE", "SEND_MESSAGE"],
    },
    {
      webhook: {
        enabled: true,
        url: config.webhookUrl,
        byEvents: false,
        base64: false,
        events: ["MESSAGES_UPDATE", "SEND_MESSAGE"],
      },
    },
  ];

  for (const body of payloads) {
    try {
      const response = await axios.post(url, body, {
        headers,
        timeout: 8000,
        validateStatus: (status) => status < 500,
      });
      if (response.status < 400) {
        logger.logInfo(`Evolution webhook registered at ${config.webhookUrl}`);
        return true;
      }
    } catch {
      // try the next payload shape
    }
  }

  logger.logWarning("Could not register Evolution webhook; WhatsApp ACK will not be required");
  return false;
}
