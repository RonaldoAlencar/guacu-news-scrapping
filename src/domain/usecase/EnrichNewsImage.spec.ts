import EnrichNewsImage from "./EnrichNewsImage";
import { NewsItem } from "../entities/NewsItem";

const base: NewsItem = {
  title: "Notícia",
  link: "https://site.com/a",
  postedAt: "23/10/2026",
  source: "O Regional",
  city: "Mogi Guaçu",
};

describe("EnrichNewsImage", () => {
  const ogPage = `<html><head><meta property="og:image" content="/capa.jpg"></head></html>`;

  it("fills imageUrl from og:image when the listing had no image", async () => {
    const http = { get: jest.fn().mockResolvedValue(ogPage) };
    const result = await new EnrichNewsImage(http).execute([{ ...base }]);

    expect(http.get).toHaveBeenCalledWith("https://site.com/a", "axios");
    expect(result[0].imageUrl).toBe("https://site.com/capa.jpg");
  });

  it("does not fetch pages for items that already have an image", async () => {
    const http = { get: jest.fn() };
    const items = [{ ...base, imageUrl: "https://site.com/ok.jpg" }];

    const result = await new EnrichNewsImage(http).execute(items);

    expect(http.get).not.toHaveBeenCalled();
    expect(result[0].imageUrl).toBe("https://site.com/ok.jpg");
  });

  it("keeps the news when the article page fails", async () => {
    const http = { get: jest.fn().mockRejectedValue(new Error("timeout")) };
    const result = await new EnrichNewsImage(http).execute([{ ...base }]);

    expect(result).toHaveLength(1);
    expect(result[0].imageUrl).toBeUndefined();
  });

  it("limits how many pages are fetched per source", async () => {
    const http = { get: jest.fn().mockResolvedValue(ogPage) };
    const items = Array.from({ length: 10 }, (_, i) => ({ ...base, link: `https://site.com/${i}` }));

    await new EnrichNewsImage(http).execute(items, "axios", 3);

    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it("uses the source engine when provided", async () => {
    const http = { get: jest.fn().mockResolvedValue(ogPage) };
    await new EnrichNewsImage(http).execute([{ ...base }], "playwright");

    expect(http.get).toHaveBeenCalledWith("https://site.com/a", "playwright");
  });
});
