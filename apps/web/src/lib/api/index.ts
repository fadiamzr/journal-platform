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
 * Live mode reads the real published catalog (GET /public/*); mock mode the seed catalog.
 */
export const publicCatalogApi: Pick<
  ApiClient,
  "listIssues" | "getIssue" | "listArticles" | "getArticle" | "searchArticles"
> = api;

export * from "./client";
export * from "./capabilities";
export { resetDemoData } from "./mock/store";
