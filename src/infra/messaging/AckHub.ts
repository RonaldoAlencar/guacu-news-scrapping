import { isWhatsappAcked, isWhatsappRejected } from "./whatsappAck";

export default class AckHub {
  private readonly acked = new Set<string>();
  private readonly waiters = new Map<string, Array<() => void>>();

  notify(messageId: string, status: unknown): void {
    const id = messageId.trim();
    if (!id) {
      return;
    }
    if (isWhatsappAcked(status)) {
      this.acked.add(id);
      this.flush(id);
      return;
    }
    if (isWhatsappRejected(status)) {
      this.flush(id);
    }
  }

  hasAcked(messageId: string): boolean {
    return this.acked.has(messageId);
  }

  waitForAck(messageId: string, timeoutMs: number): Promise<void> {
    if (this.hasAcked(messageId)) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.removeWaiter(messageId, onAck);
        reject(new Error(`timeout waiting ACK for ${messageId}`));
      }, timeoutMs);
      const onAck = () => {
        clearTimeout(timer);
        if (this.hasAcked(messageId)) {
          resolve();
          return;
        }
        reject(new Error(`WhatsApp rejected message ${messageId}`));
      };
      const queue = this.waiters.get(messageId) ?? [];
      queue.push(onAck);
      this.waiters.set(messageId, queue);
    });
  }

  private flush(messageId: string): void {
    const queue = this.waiters.get(messageId) ?? [];
    this.waiters.delete(messageId);
    queue.forEach((callback) => callback());
  }

  private removeWaiter(messageId: string, waiter: () => void): void {
    const queue = (this.waiters.get(messageId) ?? []).filter((item) => item !== waiter);
    if (queue.length === 0) {
      this.waiters.delete(messageId);
      return;
    }
    this.waiters.set(messageId, queue);
  }
}
