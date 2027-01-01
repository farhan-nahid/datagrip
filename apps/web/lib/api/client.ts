export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

let inflightSessionPromise: Promise<boolean> | null = null;

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!configured) {
    if (process.env.NODE_ENV === "production") {
      throw new ApiClientError(
        "NEXT_PUBLIC_API_URL is required in production (set an http(s) API URL or '/' for same-origin proxy).",
        500,
      );
    }
    return "";
  }
  if (configured === "/" || configured.toLowerCase() === "same-origin") {
    return "";
  }
  const normalized = configured.replace(/\/+$/, "");
  if (normalized.startsWith("/")) {
    throw new ApiClientError(
      `Invalid NEXT_PUBLIC_API_URL "${configured}". Use "/" or "same-origin" for same-origin proxy mode, or a full http(s) URL.`,
      500,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new ApiClientError(
      `Invalid NEXT_PUBLIC_API_URL "${configured}". Must be an http(s) URL, "/", or "same-origin".`,
      500,
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiClientError(
      `Invalid NEXT_PUBLIC_API_URL protocol "${parsed.protocol}".`,
      500,
    );
  }
  return normalized;
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function ensureApiSession(): Promise<boolean> {
  if (inflightSessionPromise) {
    return inflightSessionPromise;
  }
  inflightSessionPromise = (async () => {
    try {
      const headers = new Headers();
      headers.set("X-Request-Id", generateRequestId());
      const res = await fetch(buildApiUrl("/api/auth/session"), {
        method: "POST",
        headers,
        credentials: "include",
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      inflightSessionPromise = null;
    }
  })();
  return inflightSessionPromise;
}

export async function apiRequest(
  path: string,
  init: RequestInit = {},
  allowSessionRetry = true,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("X-Request-Id")) {
    headers.set("X-Request-Id", generateRequestId());
  }

  const url = buildApiUrl(path);
  const res = await fetch(url, {
    ...init,
    headers,
    credentials: "include",
  });

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const isAuthEndpoint = normalizedPath.startsWith("/api/auth/");
  if (res.status === 401 && allowSessionRetry && !isAuthEndpoint) {
    const established = await ensureApiSession();
    if (established) {
      return apiRequest(path, init, false);
    }
  }

  return res;
}

export async function parseApiResponse<T extends { ok: boolean; error?: string }>(
  res: Response,
  fallbackError: string,
): Promise<T> {
  const data = (await res.json().catch(() => ({
    ok: false,
    error: fallbackError,
  }))) as T & { requestId?: string };

  if (!res.ok || !data.ok) {
    throw new ApiClientError(
      data.error ?? fallbackError,
      res.status,
      data.requestId ?? res.headers.get("X-Request-Id") ?? undefined,
    );
  }
  return data;
}
