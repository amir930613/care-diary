# Deployment

The app is a static site. HTTPS is required for installation, offline work, notifications and encrypted backups. Hosting gets only `dist/`: no regimen, photos or records.

Anyone who knows the address can open the empty app. They cannot see your records, which exist only on your device. Keep one address: browser storage belongs to the origin, so a new address starts empty. Move data with a backup.

## Cloudflare Pages (recommended)

Works without a public repository.

1. Create a free Cloudflare account.
2. `npm install && npm run build`
3. `npx wrangler login`
4. `npm run deploy:cloudflare`

The first run creates the project. Without the terminal: Cloudflare dashboard, Workers & Pages, Create, Pages, upload the `dist` folder. `public/_headers` sets the security and caching headers.

## GitHub Pages

On a free plan the repository must be public, so the source code is visible. Check `git status` first: `private/` must not be listed.

1. Create a repository and push the project.
2. Repository settings, Pages, Source: GitHub Actions.
3. `.github/workflows/pages.yml` runs the tests, builds with the base path `/<repository>/` and publishes. It starts only by hand (Actions, Deploy to GitHub Pages, Run workflow).

GitHub Pages ignores `_headers`; the app works without them.

## Base path

`BASE_PATH` is `/` by default. For a subfolder: `BASE_PATH=/folder/ npm run build`. It must start and end with `/`.

## Updates

Publish the new build to the same address. Open apps show «Доступно обновление». Records are kept.
