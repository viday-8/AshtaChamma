// The "old address" Worker: it does nothing except send every visitor to the new address, keeping the path.
// Deployed under the OLD Worker name after the data has moved (see server/redirect.wrangler.toml).
export interface RedirectEnv {
  /** The new address, e.g. https://ashtachamma.<your-subdomain>.workers.dev (set with --var when deploying) */
  NEW_ORIGIN?: string;
}

export function redirectTarget(requestUrl: string, newOrigin: string): string {
  const u = new URL(requestUrl);
  return newOrigin.replace(/\/+$/, '') + u.pathname + u.search + u.hash;
}

export default {
  async fetch(request: Request, env: RedirectEnv): Promise<Response> {
    if (!env.NEW_ORIGIN) return new Response('The new address is not set up yet.', { status: 500 });
    const safe = request.method === 'GET' || request.method === 'HEAD';
    // 301 for pages (browsers remember it); 308 keeps the method for anything else.
    return Response.redirect(redirectTarget(request.url, env.NEW_ORIGIN), safe ? 301 : 308);
  },
};
