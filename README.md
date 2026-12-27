# VibeType

Type anything, build it out of real-looking materials, light it, save a picture.

```bash
npm install
npm run dev
```

Needs WebGL 2. The picture starts rough and sharpens over a second or two while nothing is moving.

## Hosting

Static files on Cloudflare Workers, configured in `wrangler.jsonc`, with response headers in `public/_headers`.

- **From GitHub:** connect the repository to a Worker named `vibetype`. Build command `npm run build`, deploy command `npx wrangler deploy`.
- **From your computer:** `npm run deploy`. It asks you to sign in the first time.

The share-image address in `index.html` is absolute. Change it if the site moves to another domain.

## Licences

Fredoka, Instrument Sans and JetBrains Mono are under the SIL Open Font License. The licence texts are in `src/fonts`.
