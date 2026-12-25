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

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!configured) {
    return "";
  }
  return configured.replace(/\/+$/, "");
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}

export async function apiRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(buildApiUrl(path), {
    ...init,
    headers,
    credentials: "include",
  });
}

export async function ensureApiSession(): Promise<boolean> {
  if (!getApiBaseUrl()) {
    return true;
  }
  const res = await apiRequest("/api/auth/session", { method: "POST" });
  return res.ok;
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
    throw new ApiClientError(data.error ?? fallbackError, res.status, data.requestId);
  }
  return data;
}
