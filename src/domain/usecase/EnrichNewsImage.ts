import { NewsItem } from "../entities/NewsItem";
import { extractOgImage } from "../../utils/ogImage";

/**
 * Fills NewsItem.imageUrl by reading the article page (og:image) for items
 * whose source listing did not expose an image.
 */
export default class EnrichNewsImage {
  constructor(
    private readonly http: {
      get(url: string, engine?: "axios" | "playwright"): Promise<string>;
    },
  ) {}

  async execute(
    items: NewsItem[],
    engine: "axios" | "playwright" = "axios",
    limit = 8,
  ): Promise<NewsItem[]> {
    const missing = items.filter((item) => !item.imageUrl).slice(0, limit);
    if (missing.length === 0) {
      return items;
    }

    const resolved = new Map<string, string>();
    await Promise.all(
      missing.map(async (item) => {
        try {
          const html = await this.http.get(item.link, engine);
          const image = extractOgImage(html, item.link);
          if (image) {
            resolved.set(item.link, image);
          }
        } catch {
          // Image is optional; a missing og:image must not break the scrape.
        }
      }),
    );

    return items.map((item) => {
      const image = resolved.get(item.link);
      return item.imageUrl || !image ? item : { ...item, imageUrl: image };
    });
  }
}
