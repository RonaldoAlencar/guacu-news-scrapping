import http from "http";
import { createHash, timingSafeEqual } from "crypto";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";

export type HealthCheck = {
  name: string;
  check: () => Promise<boolean>;
};

export type HealthSnapshot = {
  status: "ok" | "degraded";
  checks: Record<string, "ok" | "error">;
};

export async function collectHealth(checks: HealthCheck[]): Promise<HealthSnapshot> {
  const result: HealthSnapshot = { status: "ok", checks: {} };
  await Promise.all(
    checks.map(async (item) => {
      try {
        result.checks[item.name] = (await item.check()) ? "ok" : "error";
      } catch {
        result.checks[item.name] = "error";
      }
      if (result.checks[item.name] === "error") {
        result.status = "degraded";
      }
    }),
  );
  return result;
}

const MAX_WEBHOOK_BYTES = 1024 * 1024;

function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * The webhook is off unless WHATSAPP_WEBHOOK_TOKEN is set, and then the caller must send
 * the token as ?token=... (put it in the webhook URL registered in Evolution) or in the
 * X-Webhook-Token header. Anyone on the LAN could otherwise forge delivery receipts.
 */
export function webhookAuthorized(request: http.IncomingMessage, token: string): boolean {
  if (!token) {
    return false;
  }
  const url = new URL(request.url ?? "/", "http://localhost");
  const header = request.headers["x-webhook-token"];
  const given = url.searchParams.get("token") ?? (Array.isArray(header) ? header[0] : header) ?? "";
  return sameSecret(given, token);
}

export function startHealthServer(
  port: number,
  logger: LoggerAdapter,
  checks: HealthCheck[] = [],
  onEvolutionWebhook?: (body: unknown) => void,
  webhookToken: string = process.env.WHATSAPP_WEBHOOK_TOKEN ?? "",
): http.Server {
  const server = http.createServer((request, response) => {
    const path = (request.url ?? "").split("?")[0];

    if (request.method === "POST" && path.startsWith("/webhook/evolution")) {
      if (!webhookAuthorized(request, webhookToken)) {
        response.writeHead(webhookToken ? 401 : 404);
        response.end();
        request.resume();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      let tooLarge = false;
      request.on("data", (chunk) => {
        if (tooLarge) {
          return;
        }
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_WEBHOOK_BYTES) {
          tooLarge = true;
          chunks.length = 0;
          response.writeHead(413, { Connection: "close" });
          response.end();
          request.destroy();
          return;
        }
        chunks.push(buffer);
      });
      request.on("end", () => {
        if (tooLarge) {
          return;
        }
        let body: unknown = {};
        const raw = Buffer.concat(chunks).toString("utf8");
        if (raw) {
          try {
            body = JSON.parse(raw);
          } catch {
            body = {};
          }
        }
        onEvolutionWebhook?.(body);
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: true }));
      });
      request.on("error", () => {
        if (response.headersSent) {
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: false }));
      });
      return;
    }

    if (request.method !== "GET" || path !== "/health") {
      response.writeHead(404);
      response.end();
      return;
    }

    collectHealth(checks)
      .then((snapshot) => {
        response.writeHead(snapshot.status === "ok" ? 200 : 503, {
          "Content-Type": "application/json",
        });
        response.end(JSON.stringify(snapshot));
      })
      .catch((error) => {
        logger.logError(error instanceof Error ? error.message : String(error));
        response.writeHead(503, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ status: "degraded", checks: {} }));
      });
  });

  server.listen(port, () => {
    logger.logInfo(`Health server listening on :${port}/health`);
  });

  return server;
}
