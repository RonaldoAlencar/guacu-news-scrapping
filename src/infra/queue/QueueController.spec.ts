import { Job } from "bullmq";
import SendMessage from "../../domain/adapters/SendMessage";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";
import { NewsItem } from "../../domain/entities/NewsItem";
import QueueController from "./QueueController";
import { isSafeImageUrl } from "../../utils/safeImageUrl";

jest.mock("../../utils/safeImageUrl", () => ({ isSafeImageUrl: jest.fn() }));
const safeImage = isSafeImageUrl as jest.MockedFunction<typeof isSafeImageUrl>;

jest.mock("bullmq", () => ({
  Worker: jest.fn().mockImplementation((_name, processor) => ({
    processor,
    on: jest.fn(),
  })),
  UnrecoverableError: class UnrecoverableError extends Error {},
}));

type Processor = (job: Job<NewsItem>) => Promise<void>;

const news: NewsItem = {
  title: "Obra na avenida",
  link: "https://oimpactomogi.com.br/obra",
  postedAt: "12/09/2026",
  source: "O Impacto",
  city: "Mogi Guaçu",
};

describe("QueueController worker", () => {
  const logger: LoggerAdapter = {
    logDebug: jest.fn(),
    logError: jest.fn(),
    logInfo: jest.fn(),
    logWarning: jest.fn(),
  };

  const config = {
    redis: { host: "127.0.0.1", port: 6379, db: 0 },
    sendDelayMs: 0,
  } as never;

  beforeEach(() => safeImage.mockResolvedValue(true));

  function processorFor(sendMessage: SendMessage): Processor {
    const controller = new QueueController(config, sendMessage, logger);
    const worker = controller.start() as unknown as { processor: Processor };
    return worker.processor;
  }

  it("sends media when the job has an image", async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const sendMedia = jest.fn().mockResolvedValue(undefined);
    const processor = processorFor({ send, sendMedia });

    await processor({ data: { ...news, imageUrl: "https://site/foto.jpg" } } as Job<NewsItem>);

    expect(sendMedia).toHaveBeenCalledWith(expect.stringContaining("*Obra na avenida*"), "https://site/foto.jpg");
    expect(send).not.toHaveBeenCalled();
  });

  it("falls back to text when the job has no image", async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const sendMedia = jest.fn();
    const processor = processorFor({ send, sendMedia });

    await processor({ data: { ...news } } as Job<NewsItem>);

    expect(send).toHaveBeenCalledWith(expect.stringContaining("https://oimpactomogi.com.br/obra"));
    expect(sendMedia).not.toHaveBeenCalled();
  });

  it("falls back to text when the sender has no sendMedia", async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const processor = processorFor({ send });

    await processor({ data: { ...news, imageUrl: "https://site/foto.jpg" } } as Job<NewsItem>);

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends text when the image points to an internal host", async () => {
    safeImage.mockResolvedValue(false);
    const send = jest.fn().mockResolvedValue(undefined);
    const sendMedia = jest.fn();
    const processor = processorFor({ send, sendMedia });

    await processor({ data: { ...news, imageUrl: "http://192.168.15.200:4000/x" } } as Job<NewsItem>);

    expect(sendMedia).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
    expect(logger.logWarning).toHaveBeenCalledWith(expect.stringContaining("192.168.15.200"));
  });
});
