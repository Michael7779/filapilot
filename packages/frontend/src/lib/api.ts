import type { ApiResult } from "@filapilot/shared";
import { apiPath } from "./apiPath.js";

export class ApiRequestError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  return send<T>(apiPath(path), init);
}

// Immer beim eigenen Server, auch waehrend ein Lager einer verbundenen Installation gewaehlt ist
export async function localApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  return send<T>(path, init);
}

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers
    }
  });

  const body = (await response.json()) as ApiResult<T>;
  if (body.error) {
    throw new ApiRequestError(body.error.code, body.error.message);
  }
  return body.data;
}
