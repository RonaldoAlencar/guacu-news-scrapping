import { NewsItem } from "../entities/NewsItem";

export default interface NewsScrapperAdapter {
  readonly source: string;
  readonly httpEngine?: "axios" | "playwright";
  scrap(): Promise<NewsItem[]>;
}
