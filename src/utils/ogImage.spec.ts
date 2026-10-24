import { load } from "cheerio";
import { extractOgImage, rssItemImage } from "./ogImage";

describe("extractOgImage", () => {
  it("prefers og:image:secure_url and resolves relative urls", () => {
    const html = `
      <html><head>
        <meta property="og:image" content="/foto.jpg">
        <meta property="og:image:secure_url" content="https://site.com/capa.jpg">
      </head></html>`;
    expect(extractOgImage(html, "https://site.com/noticia/1")).toBe("https://site.com/capa.jpg");
  });

  it("falls back to twitter:image and resolves against the article url", () => {
    const html = `<html><head><meta name="twitter:image" content="img/foto.webp"></head></html>`;
    expect(extractOgImage(html, "https://site.com/a/b")).toBe("https://site.com/a/img/foto.webp");
  });

  it("ignores data uris and inline placeholders", () => {
    const html = `
      <html><head><meta property="og:image" content="data:image/gif;base64,R0lGOD"></head>
      <body><article><img src="/real.png"></article></body></html>`;
    expect(extractOgImage(html, "https://site.com/post")).toBe("https://site.com/real.png");
  });

  it("returns an empty string when the page has no image", () => {
    expect(extractOgImage("<html><body><p>sem foto</p></body></html>", "https://x.com")).toBe("");
  });
});

describe("rssItemImage", () => {
  const image = (xml: string) => rssItemImage(load(xml, { xml: true })("item").first());

  it("reads media:content", () => {
    const xml = `<item><media:content url="https://cdn.com/foto.jpg"/></item>`;
    expect(image(xml)).toBe("https://cdn.com/foto.jpg");
  });

  it("reads the enclosure url", () => {
    const xml = `<item><enclosure url="https://cdn.com/e.png" type="image/png"/></item>`;
    expect(image(xml)).toBe("https://cdn.com/e.png");
  });

  it("falls back to an img inside description", () => {
    const xml = `<item><description>&lt;img src="https://cdn.com/d.jpg" /&gt;</description></item>`;
    expect(image(xml)).toBe("https://cdn.com/d.jpg");
  });

  it("returns an empty string without any image", () => {
    expect(image(`<item><title>sem foto</title></item>`)).toBe("");
  });
});
