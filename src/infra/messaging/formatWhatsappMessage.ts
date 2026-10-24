import { NewsItem } from "../../domain/entities/NewsItem";
import { formatPostedAt } from "../../utils/formatDate";

type FormattableNews = Pick<NewsItem, "source" | "title" | "link" | "postedAt" | "imageUrl">;

/** WhatsApp caps a single message at ~65k chars; keep headlines readable. */
const MAX_TITLE_LENGTH = 300;

function shortTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  return clean.length > MAX_TITLE_LENGTH ? `${clean.slice(0, MAX_TITLE_LENGTH - 1)}…` : clean;
}

/**
 * Body used both as the image caption (when the item has a photo) and as a
 * standalone text message (when it does not).
 * WhatsApp has no font sizing, so the headline gets *bold* to stand out.
 */
export function formatWhatsappMessage(news: FormattableNews): string {
  const source = news.source ? `📰 ${news.source}\n` : "📰 ";
  const title = `*${shortTitle(news.title)}*`;
  const postedAt = formatPostedAt(news.postedAt);
  const date = postedAt ? `\n🗓 ${postedAt}` : "";
  return `${source}${title}\n\n${news.link}${date}`;
}
