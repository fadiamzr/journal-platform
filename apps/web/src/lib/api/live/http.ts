import { ApiError } from "@/lib/api/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const DEFAULT_API_BASE_URL = "http://localhost:8000";
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) return DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, "");
}

export interface BackendErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    request_id?: string;
  };
  detail?: string;
}

export interface AuthTokenProvider {
  getAccessToken: () => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
  onSessionExpired?: () => void;
}

let registeredExpiredHandler: (() => void) | undefined;

export function setSessionExpiredHandler(handler: (() => void) | undefined): void {
  registeredExpiredHandler = handler;
}

const defaultTokenProvider: AuthTokenProvider = {
  async getAccessToken() {
    if (!isSupabaseConfigured()) return null;
    const supabase = createSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  },
  async refreshAccessToken() {
    if (!isSupabaseConfigured()) return null;
    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session?.access_token) {
      return null;
    }
    return data.session.access_token;
  },
  onSessionExpired() {
    registeredExpiredHandler?.();
  },
};

export function parseBackendError(
  status: number,
  bodyText: string,
  responseRequestId?: string | null
): ApiError {
  try {
    const parsed = JSON.parse(bodyText) as BackendErrorEnvelope;
    if (parsed?.error) {
      const code = parsed.error.code || `HTTP_${status}`;
      const message = parsed.error.message || `Request failed with status ${status}`;
      const requestId = parsed.error.request_id || responseRequestId || undefined;
      return new ApiError(message, status, code, parsed, requestId);
    }
    if (parsed?.detail) {
      return new ApiError(
        String(parsed.detail),
        status,
        `HTTP_${status}`,
        parsed,
        responseRequestId || undefined
      );
    }
  } catch {
    // Non-JSON error body
  }

  return new ApiError(
    bodyText.trim() || `Request failed with status ${status}`,
    status,
    `HTTP_${status}`,
    undefined,
    responseRequestId || undefined
  );
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  tokenProvider?: AuthTokenProvider;
  skipAuth?: boolean;
}

function combineSignals(
  externalSignal?: AbortSignal,
  timeoutMs: number = 30000
): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

/**
 * Typed JSON HTTP wrapper for the FastAPI backend.
 * - Injects Bearer token from Supabase Auth
 * - Parses {"error": {"code", "message", "request_id"}} into ApiError
 * - Handles 401 by refreshing once and retrying once, then firing expiry handler
 * - Maps network/timeout errors cleanly without ever logging tokens
 */
export async function liveFetchJson<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    method = "GET",
    body,
    headers = {},
    timeoutMs = 30000,
    signal: externalSignal,
    tokenProvider = defaultTokenProvider,
    skipAuth = false,
  } = options;

  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  const execute = async (token: string | null): Promise<Response> => {
    const { signal, cleanup, didTimeout } = combineSignals(externalSignal, timeoutMs);
    const reqHeaders: Record<string, string> = {
      Accept: "application/json",
      ...headers,
    };

    if (body !== undefined) {
      reqHeaders["Content-Type"] = "application/json";
    }
    if (token && !skipAuth) {
      reqHeaders["Authorization"] = `Bearer ${token}`;
    }

    try {
      return await fetch(url, {
        method,
        headers: reqHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal,
      });
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new ApiError("Request cancelled", 0, "ABORTED");
      }
      if (didTimeout()) {
        throw new ApiError(
          "Cannot reach the server: request timed out.",
          0,
          "NETWORK_TIMEOUT",
          err
        );
      }
      throw new ApiError(
        "Cannot reach the server. Please check your connection and try again.",
        0,
        "NETWORK_ERROR",
        err
      );
    } finally {
      cleanup();
    }
  };

  let token = skipAuth ? null : await tokenProvider.getAccessToken();
  let response = await execute(token);

  if (response.status === 401 && !skipAuth) {
    const refreshed = await tokenProvider.refreshAccessToken();
    if (refreshed) {
      token = refreshed;
      response = await execute(token);
    }

    if (response.status === 401) {
      tokenProvider.onSessionExpired?.();
      const errText = await response.text().catch(() => "");
      throw parseBackendError(401, errText, response.headers.get("X-Request-ID"));
    }
  }

  const reqId = response.headers.get("X-Request-ID");

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw parseBackendError(response.status, errText, reqId);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export interface MultipartUploadOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  tokenProvider?: AuthTokenProvider;
}

/**
 * Validates that a file is a PDF and under 50 MB before uploading.
 */
export function validatePdfFileBeforeUpload(file: File | { name: string; size: number; type?: string }): void {
  const isPdfName = file.name.toLowerCase().endsWith(".pdf");
  const isPdfMime = !file.type || file.type === "application/pdf";
  if (!isPdfName && !isPdfMime) {
    throw new ApiError(
      "Invalid file format: only PDF documents are accepted.",
      422,
      "INVALID_FILE_TYPE"
    );
  }
  if (!isPdfName && file.type && file.type !== "application/pdf") {
    throw new ApiError(
      "Invalid file format: only PDF documents are accepted.",
      422,
      "INVALID_FILE_TYPE"
    );
  }
  if (file.size <= 0) {
    throw new ApiError("PDF file is empty.", 422, "EMPTY_FILE");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new ApiError(
      "File size exceeds maximum allowed limit of 50 MB.",
      413,
      "PAYLOAD_TOO_LARGE"
    );
  }
}

/**
 * Multipart PDF uploader using XMLHttpRequest to support real upload progress events (0-100%),
 * cancellation via AbortSignal, pre-upload client validation, and 401 refresh-retry.
 */
export async function liveUploadMultipart<T>(
  path: string,
  file: File,
  options: MultipartUploadOptions = {}
): Promise<T> {
  validatePdfFileBeforeUpload(file);

  const {
    onProgress,
    signal,
    timeoutMs = 120000,
    tokenProvider = defaultTokenProvider,
  } = options;

  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  const sendXhr = (token: string | null): Promise<{ status: number; body: string; requestId: string | null }> => {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new ApiError("Upload cancelled", 0, "ABORTED"));
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      xhr.timeout = timeoutMs;

      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      const onAbort = () => {
        xhr.abort();
      };

      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress?.(percent);
        }
      };

      xhr.onload = () => {
        if (signal) signal.removeEventListener("abort", onAbort);
        const reqId = xhr.getResponseHeader("X-Request-ID");
        resolve({
          status: xhr.status,
          body: xhr.responseText || "",
          requestId: reqId,
        });
      };

      xhr.onerror = () => {
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(
          new ApiError(
            "Cannot reach the server. Please check your connection and try again.",
            0,
            "NETWORK_ERROR"
          )
        );
      };

      xhr.ontimeout = () => {
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(
          new ApiError(
            "Upload timed out while connecting to the server.",
            0,
            "NETWORK_TIMEOUT"
          )
        );
      };

      xhr.onabort = () => {
        if (signal) signal.removeEventListener("abort", onAbort);
        reject(new ApiError("Upload cancelled", 0, "ABORTED"));
      };

      const formData = new FormData();
      formData.append("file", file, file.name);
      xhr.send(formData);
    });
  };

  let token = await tokenProvider.getAccessToken();
  let result = await sendXhr(token);

  if (result.status === 401) {
    const refreshed = await tokenProvider.refreshAccessToken();
    if (refreshed) {
      token = refreshed;
      result = await sendXhr(token);
    }

    if (result.status === 401) {
      tokenProvider.onSessionExpired?.();
      throw parseBackendError(401, result.body, result.requestId);
    }
  }

  if (result.status < 200 || result.status >= 300) {
    throw parseBackendError(result.status, result.body, result.requestId);
  }

  onProgress?.(100);
  return JSON.parse(result.body) as T;
}
