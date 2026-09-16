import http from "http";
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

export function startHealthServer(
  port: number,
  logger: LoggerAdapter,
  checks: HealthCheck[] = [],
  onEvolutionWebhook?: (body: unknown) => void,
): http.Server {
  const server = http.createServer((request, response) => {
    const path = (request.url ?? "").split("?")[0];

    if (request.method === "POST" && path.startsWith("/webhook/evolution")) {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      request.on("end", () => {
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
