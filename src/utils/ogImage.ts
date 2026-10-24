import { load } from "cheerio";

function absolutize(url: string, baseUrl?: string): string {
  const value = url.trim();
  if (!value || value.startsWith("data:")) {
    return "";
  }
  try {
    return baseUrl ? new URL(value, baseUrl).toString() : new URL(value).toString();
  } catch {
    return "";
  }
}

/**
 * Picks the best preview image from an article page.
 * Order follows what WhatsApp/Telegram show: og:image, twitter:image, then the first content image.
 */
export function extractOgImage(html: string, baseUrl?: string): string {
  const $ = load(html);
  const candidates = [
    $('meta[property="og:image:secure_url"]').attr("content"),
    $('meta[property="og:image"]').attr("content"),
    $('meta[property="og:image:url"]').attr("content"),
    $('meta[name="og:image"]').attr("content"),
    $('meta[name="twitter:image"]').attr("content"),
    $('meta[property="twitter:image"]').attr("content"),
    $('meta[itemprop="image"]').attr("content"),
    $('link[rel="image_src"]').attr("href"),
  ];

  for (const candidate of candidates) {
    const url = candidate ? absolutize(candidate, baseUrl) : "";
    if (url.startsWith("http")) {
      return url;
    }
  }

  const contentImage =
    $("article img").first().attr("src") ||
    $("figure img").first().attr("src") ||
    $(".entry-content img").first().attr("src") ||
    $("img").first().attr("src") ||
    "";

  return absolutize(contentImage, baseUrl);
}

/** Extracts the image URL from an RSS <item> (media:content, media:thumbnail, enclosure or inline <img>). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rssItemImage($item: any): string {
  const raw =
    $item.find("enclosure").attr("url") ||
    $item.find("media\\:content").first().attr("url") ||
    $item.find("media\\:thumbnail").first().attr("url") ||
    $item.find("content").first().attr("url") ||
    $item.find("thumbnail").first().attr("url") ||
    "";

  const direct = absolutize(raw);
  if (direct) {
    return direct;
  }

  return extractOgImage($item.find("description").first().text());
}
