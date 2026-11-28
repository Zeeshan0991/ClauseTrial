// Local dev falls back to the FastAPI default. A production build with no NEXT_PUBLIC_API_URL
// is treated as "not connected" and makes no requests: no calls to a visitor's localhost.
const RAW_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8000" : "");

export const API_BASE = RAW_BASE.replace(/\/$/, "");
export const apiConfigured = API_BASE.length > 0;
export const api = (path: string) => `${API_BASE}${path}`;

export type ApiErrorKind =
  | "not_configured" | "unreachable" | "timeout" | "server" | "not_found" | "client" | "parse";

export class ApiError extends Error {
  kind: ApiErrorKind;
  status?: number;
  constructor(kind: ApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

// Connection state, shared with the banner and with useApi's auto-retry.
type Conn = "unknown" | "online" | "offline";
let connState: Conn = "unknown";
const listeners = new Set<() => void>();
export const getConnection = (): Conn => connState;
export const subscribeConnection = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
function setConnection(next: Conn) {
  if (next !== connState) {
    connState = next;
    listeners.forEach((l) => l());
  }
}

async function toApiError(res: Response): Promise<ApiError> {
  let detail = "";
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") detail = body.detail;
  } catch {
    /* body was not JSON */
  }
  const kind: ApiErrorKind = res.status === 404 ? "not_found" : res.status >= 500 ? "server" : "client";
  return new ApiError(kind, detail || res.statusText || `Request failed (${res.status})`, res.status);
}

export async function apiFetch(path: string, init: RequestInit = {}, timeoutMs = 20000): Promise<Response> {
  if (!apiConfigured) throw new ApiError("not_configured", "No API is configured for this deployment.");

  const controller = new AbortController();
  const outer = init.signal ?? null;
  const onOuterAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", onOuterAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(api(path), { ...init, signal: controller.signal });
    setConnection("online");              // any HTTP response means the service is reachable
    if (!res.ok) throw await toApiError(res);
    return res;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (outer?.aborted) throw e;          // the caller cancelled; not a connection problem
    setConnection("offline");
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new ApiError("timeout", "The service took too long to respond.");
    }
    throw new ApiError("unreachable", "Could not reach the service.");
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", onOuterAbort);
  }
}

// Some endpoints return HTTP 200 with {"error": "..."} instead of a 404. Normalise that here.
function isLegacyError(d: unknown): d is { error: string } {
  return (
    !!d && typeof d === "object" && !Array.isArray(d) &&
    typeof (d as Record<string, unknown>).error === "string" &&
    Object.keys(d as object).length === 1
  );
}

export async function apiJson<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  const res = await apiFetch(path, init, timeoutMs);
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiError("parse", "The service returned an unreadable response.");
  }
  if (isLegacyError(data)) throw new ApiError("not_found", data.error, 404);
  return data as T;
}