export class WhatsappAckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhatsappAckError";
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

export function isWhatsappAcked(status: unknown): boolean {
  if (typeof status === "number") {
    return status >= 2;
  }
  if (typeof status !== "string") {
    return false;
  }
  const normalized = status.toUpperCase();
  return (
    normalized === "SERVER_ACK" ||
    normalized === "DELIVERY_ACK" ||
    normalized === "READ" ||
    normalized === "PLAYED"
  );
}

export function isWhatsappRejected(status: unknown): boolean {
  return status === 0 || String(status).toUpperCase() === "ERROR";
}

// Evolution Go answers /send/text with data.Info (whatsmeow) instead of key/status.
function evolutionGoInfo(payload: unknown): Record<string, unknown> | undefined {
  return asRecord(asRecord(asRecord(payload)?.data)?.Info);
}

export function evolutionMessageKey(
  payload: unknown,
): { id: string; remoteJid?: string } | undefined {
  const info = evolutionGoInfo(payload);
  const infoId = String(info?.ID ?? "").trim();
  if (infoId) {
    const chat = String(info?.Chat ?? "").trim();
    return chat ? { id: infoId, remoteJid: chat } : { id: infoId };
  }
  const root = asRecord(payload);
  const nested = asRecord(root?.data);
  const key = asRecord(root?.key) ?? asRecord(nested?.key);
  const id = String(key?.id ?? "").trim();
  if (!id) {
    return undefined;
  }
  const remoteJid = String(key?.remoteJid ?? "").trim();
  return remoteJid ? { id, remoteJid } : { id };
}

function collectStatusHolders(payload: unknown): unknown[] {
  if (payload == null) {
    return [];
  }
  if (Array.isArray(payload)) {
    return payload.flatMap(collectStatusHolders);
  }
  const record = asRecord(payload);
  if (!record) {
    return [];
  }
  const holders: unknown[] = [record];
  for (const key of ["data", "messages", "records", "message"]) {
    if (record[key] !== undefined) {
      holders.push(...collectStatusHolders(record[key]));
    }
  }
  return holders;
}

export function statusFromEvolutionPayload(payload: unknown): unknown {
  // whatsmeow only returns the message info after the WhatsApp server acknowledged it.
  if (String(evolutionGoInfo(payload)?.ID ?? "").trim()) {
    return "SERVER_ACK";
  }
  for (const holder of collectStatusHolders(payload)) {
    const record = asRecord(holder);
    if (record && record.status !== undefined) {
      return record.status;
    }
  }
  return undefined;
}

export function updatesFromEvolutionWebhook(
  body: unknown,
): Array<{ id: string; status: unknown }> {
  const root = asRecord(body);
  if (!root) {
    return [];
  }
  const data = root.data ?? root.body ?? root;
  const items = Array.isArray(data) ? data : [data];
  const updates: Array<{ id: string; status: unknown }> = [];

  for (const item of items) {
    const record = asRecord(item);
    if (!record) {
      continue;
    }
    const key = asRecord(record.key) ?? asRecord(asRecord(record.update)?.key);
    const id = String(key?.id ?? record.keyId ?? record.id ?? "").trim();
    const status = record.status ?? asRecord(record.update)?.status;
    if (id && status !== undefined) {
      updates.push({ id, status });
    }
  }

  return updates;
}
