import type { Env } from './env.js';

export interface UrlContext {
  origin: string;
  hostIdentifier: string;
}

export function urlContext(request: Request, env: Env): UrlContext {
  const configured = env.PUBLIC_BASE_URL?.trim();
  const origin = configured && configured.length > 0 ? configured.replace(/\/$/, '') : new URL(request.url).origin;
  const hostIdentifier = new URL(origin).host;
  return { origin, hostIdentifier };
}

export function absoluteUrl(urls: UrlContext, path: string): string {
  return `${urls.origin}${path.startsWith('/') ? path : `/${path}`}`;
}
