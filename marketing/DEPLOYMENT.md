# Independent marketing deployment

## Separation requirement

| Hostname | Application | Deployment |
|---|---|---|
| `ashtachamma.in` | Static marketing website in this directory | Separate Cloudflare Pages project |
| `vgames.ashtachamma.in` | Existing React + Worker game | Existing production Worker; do not change |

Do not point the VGames hostname at the Pages project. Do not edit the root `wrangler.toml`, `server/wrangler.toml`, or existing Worker routes for this deployment.

## Stage first

1. In Cloudflare Pages, create a **new** Pages project connected to this repository.
2. Select the `feature/main-website` branch for the initial preview deployment.
3. Set the project root directory to `marketing`.
4. Set the build command to none (leave it empty).
5. Set the build output directory to `.`.
6. Deploy to the Pages-generated preview hostname only. Do not add a custom domain yet.
7. Check the preview homepage, rules page, Telugu page, 404 page, CSS, favicon, mobile layout, keyboard navigation and external VGames links.
8. Check the preview site's response headers and confirm the sitemap/robots files are served.

The Pages project must remain separate from the existing Worker project. Do not choose a Worker deployment or run `wrangler deploy` for this static website.

## Pre-production checklist

- Confirm the production VGames site is still accessible at `https://vgames.ashtachamma.in`.
- Confirm marketing preview pages render correctly and have no missing assets.
- Run HTML validation and accessibility checks on the preview.
- Check all canonical URLs, metadata, language alternates, structured data, sitemap and robots file.
- Confirm no VGames hostname or existing DNS record is being changed.
- Keep the current Pages preview deployment available as the rollback target.

## Production domain change — approval required

Only after preview acceptance, propose the exact Cloudflare custom-domain/DNS change for `ashtachamma.in`. Do not apply it without the site owner's explicit approval. The VGames hostname and its existing Worker custom-domain binding must remain unchanged.

Cloudflare may require a Pages domain association and DNS record for the apex domain. Review the actual records in the account before making any change; never delete or replace records blindly. If the apex already has records for email, verification, or other services, preserve them.

## Rollback

If the marketing site causes a problem:
1. Stop further domain or DNS changes.
2. Remove/disable only the marketing Pages custom-domain association, if one was added and the owner approves.
3. Restore the previous apex-domain destination using the exact pre-change record values captured before launch.
4. Verify the VGames hostname still resolves to its original Worker and that the game loads.
5. Keep the Pages preview and Git branch intact for diagnosis.

Do not roll back by modifying the existing VGames Worker or its configuration.
