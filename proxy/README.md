# 33&Me vision proxy

A tiny [Cloudflare Worker](https://workers.cloudflare.com/) that powers **"Add from
photo."** The app sends a cover photo here; this Worker asks Claude (vision) to
identify the album and returns `{ artist, album, year, label, confidence }`.

It exists so your **Anthropic API key is never shipped in the app** — it lives
only as a Worker secret.

## One-time setup

1. **Get an Anthropic API key** — <https://console.anthropic.com> → *API keys* →
   create one (starts with `sk-ant-...`). Add a little credit to the account.

2. **Install the Cloudflare CLI** (no global install needed, `npx` works):
   nothing to do — the commands below use `npx wrangler`.

3. **From this `proxy/` folder:**
   ```bash
   cd proxy
   npx wrangler login                     # opens a browser to authorize (free Cloudflare account)
   npx wrangler secret put ANTHROPIC_API_KEY   # paste your sk-ant-... key when prompted
   npx wrangler deploy
   ```

4. `deploy` prints a URL like
   `https://me33-vision.<your-subdomain>.workers.dev`.
   Put that URL in [`../config.js`](../config.js) as `PHOTO_PROXY_URL`, then
   (for the iOS app) re-sync: `./scripts/sync-web.sh && npx cap sync ios`.

## Cost

Each scan is one small image + a short reply. On the default `claude-opus-5-5`
that's roughly a cent or less per scan. To cut it ~40x, uncomment the
`MODEL = "claude-haiku-5-5"` lines in `wrangler.toml` and re-deploy — Haiku is
plenty for reading a record cover.

## Notes

- CORS is locked to the 33&Me app origins in `worker.js` (`ALLOWED`). If you move
  the web app to a new domain, add it there.
- No key, no image, and no result are stored — the Worker just forwards.
