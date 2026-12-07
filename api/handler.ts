import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../server/_core/app";

const app = createApp();
const INTERNAL_PATH_PARAM = "__playnaija_path";

/** Restore the public API URL that vercel.json forwards to this shared function. */
export function restoreApiRequestUrl(rewrittenUrl: string): string {
  const url = new URL(rewrittenUrl, "https://playnaija.invalid");
  const routedPath = url.searchParams.get(INTERNAL_PATH_PARAM);
  if (routedPath === null) return rewrittenUrl;

  url.searchParams.delete(INTERNAL_PATH_PARAM);
  const path = routedPath.startsWith("/api/")
    ? routedPath
    : `/api${routedPath.startsWith("/") ? routedPath : `/${routedPath}`}`;
  const query = url.searchParams.toString();
  return query ? `${path}?${query}` : path;
}

export default function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  request.url = restoreApiRequestUrl(request.url ?? "/");
  return (app as unknown as (
    request: IncomingMessage,
    response: ServerResponse,
  ) => unknown)(request, response);
}
