# Ashta Chamma marketing website

This directory is an independent static website for `https://ashtachamma.in`.

## Production-safety boundary

- The existing VGames React application remains at `https://vgames.ashtachamma.in`.
- This directory does not import, replace, or modify the existing React entry point, game UI, game engine, Worker, Durable Objects, API routes, package manifest, or root Wrangler configuration.
- Deploy this directory as a separate Cloudflare Pages project with **Build command: none** and **Build output directory: marketing** when deploying from the repository root, or set the Pages root directory to `marketing` and output directory to `.`.
- Attach only `ashtachamma.in` (and optionally `www.ashtachamma.in`) to this Pages project. Do not attach `vgames.ashtachamma.in` to it.

## SEO

The static HTML includes a page title, description, canonical URL, Open Graph and Twitter metadata, semantic headings, accessible navigation, and WebSite/Organization JSON-LD. `robots.txt` and `sitemap.xml` are included.

Before launch, add a verified social sharing image at `/og-image.jpg`, then add its URL to the Open Graph metadata. Submit `https://ashtachamma.in/sitemap.xml` in Google Search Console after DNS and HTTPS are active.

See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for the independent Cloudflare Pages staging, approval gate, domain separation and rollback procedure.

## Local preview

Serve this directory with any static HTTP server, for example:

```bash
npx serve marketing
```

No new application dependencies are required.
