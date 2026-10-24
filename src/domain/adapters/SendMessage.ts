export default interface SendMessage {
  send(message: string): Promise<void>;
  sendMedia?(message: string, imageUrl: string): Promise<void>;
}
