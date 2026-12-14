import { Job, UnrecoverableError, Worker } from "bullmq";
import SendMessage from "../../domain/adapters/SendMessage";
import LoggerAdapter from "../../domain/adapters/LoggerAdapter";
import NewsRepository from "../../domain/repository/NewsRepository";
import { NewsItem } from "../../domain/entities/NewsItem";
import { AppConfig } from "../config/env";
import { NEWS_QUEUE_NAME } from "./BullMQ";
import { redisConnection } from "./redis";
import { formatWhatsappMessage } from "../messaging/formatWhatsappMessage";
import { WhatsappAckError } from "../messaging/whatsappAck";
import { isSafeImageUrl } from "../../utils/safeImageUrl";

export default class QueueController {
  private worker: Worker | undefined;

  constructor(
    private readonly config: AppConfig,
    private readonly sendMessage: SendMessage,
    private readonly logger: LoggerAdapter,
    private newsRepository?: NewsRepository,
  ) {}

  setNewsRepository(repository: NewsRepository): void {
    this.newsRepository = repository;
  }

  /** The Evolution API downloads the image from inside the homelab: never hand it an internal URL. */
  private async safeImage(imageUrl?: string): Promise<string> {
    if (!imageUrl) {
      return "";
    }
    if (await isSafeImageUrl(imageUrl)) {
      return imageUrl;
    }
    this.logger.logWarning(`Image URL rejected (not a public host), sending text: ${imageUrl}`);
    return "";
  }

  start(): Worker {
    this.worker = new Worker(
      NEWS_QUEUE_NAME,
      async (job: Job<NewsItem>) => {
        const message = formatWhatsappMessage(job.data);
        try {
          const imageUrl = await this.safeImage(job.data.imageUrl);
          if (imageUrl && this.sendMessage.sendMedia) {
            await this.sendMessage.sendMedia(message, imageUrl);
          } else {
            await this.sendMessage.send(message);
          }
        } catch (error) {
          if (error instanceof WhatsappAckError) {
            throw new UnrecoverableError(error.message);
          }
          throw error;
        }
        if (this.newsRepository && job.data.link) {
          await this.newsRepository.markPublished(job.data.link);
        }
      },
      {
        connection: redisConnection(this.config.redis),
        concurrency: 1,
        lockDuration: 180000,
        limiter: { max: 1, duration: Math.max(this.config.sendDelayMs, 1000) },
      },
    );

    this.worker.on("completed", (job: Job<NewsItem>) => {
      this.logger.logInfo(`Job completed ${job.data.title}`);
    });

    this.worker.on("failed", (job: Job<NewsItem> | undefined, err: Error) => {
      this.logger.logError(`Job failed ${job?.data.title ?? "unknown"} ${err.message}`);
    });

    return this.worker;
  }

  async close(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = undefined;
    }
  }
}
