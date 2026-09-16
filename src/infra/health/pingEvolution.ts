import axios from "axios";
import { AppConfig } from "../config/env";
import { sleep } from "../../utils/formatDate";

type ConnectionState = {
  instance?: {
    state?: string;
  };
  state?: string;
};

export async function pingEvolution(config: AppConfig["whatsapp"], timeoutMs = 5000): Promise<boolean> {
  const response = await axios.get<ConnectionState>(
    `${config.apiUrl}/instance/connectionState/${config.instanceName}`,
    {
      timeout: timeoutMs,
      headers: { apikey: config.apiKey },
      validateStatus: (status) => status < 500,
    },
  );
  if (response.status >= 400) {
    return false;
  }
  const state = response.data.instance?.state ?? response.data.state ?? "";
  return state.toLowerCase() === "open";
}

export async function waitForEvolution(
  config: AppConfig["whatsapp"],
  options: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const intervalMs = options.intervalMs ?? 2_000;
  const deadline = Date.now() + timeoutMs;

  for (;;) {
    try {
      if (await pingEvolution(config)) {
        return true;
      }
    } catch {
      // Evolution may still be binding the port after a restart.
    }
    if (Date.now() >= deadline) {
      return false;
    }
    await sleep(Math.min(intervalMs, Math.max(deadline - Date.now(), 0)));
  }
}
