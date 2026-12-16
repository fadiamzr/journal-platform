import { ApiClient } from "./client";
import { mockApiClient } from "./mock/client";
import { liveApiClient } from "./live/client";
import { getApiMode } from "./capabilities";

/**
 * Universal journal platform API client.
 * Selects mock or live client based on NEXT_PUBLIC_API_MODE (defaults to mock).
 */
export const api: ApiClient = getApiMode() === "live" ? liveApiClient : mockApiClient;

/**
 * Public reader catalog API (issues, articles, search).
 * Stays backed by mock catalog in Package 0 until public read endpoints exist in Package 3,
 * while liveApiClient itself strictly throws NotAvailableYetError on those methods.
 */
export const publicCatalogApi: Pick<
  ApiClient,
  "listIssues" | "getIssue" | "listArticles" | "getArticle" | "searchArticles"
> = mockApiClient;

export * from "./client";
export * from "./capabilities";
export { resetDemoData } from "./mock/store";
