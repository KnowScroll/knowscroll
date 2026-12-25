# Role `caddy`

Caddy from its official repository: automatic HTTPS for every name, the static web app of each world from its current release, and the world's API and sockets proxied to its loopback port (#201, #228). `templates/Caddyfile.j2` is the one file it writes; edits on the server are overwritten.

## The headers of the web app

The v2 web app (an Expo export, recognised by `web/_expo/`) is sent `files/app-content-security-policy.txt` (`{socket_origin}` is the world's `wss://` host) and `X-Frame-Options: DENY`. The client's Playwright smoke serves the export with the very same file (`apps/client/e2e/serve-export.mjs`), so the smoke proves the app runs under the policy that ships.

## Caching the bundles

An existing file under `/assets/` or `/_expo/` has its content's hash in its name and is sent `Cache-Control: public, max-age=31536000, immutable`. In a world listed in `ks_missing_asset_no_store_worlds` (`group_vars/all.yml`; dev only) a file that does not exist there, or a folder, is answered with the same empty 404 and `Cache-Control: no-store`, so that no browser or cache remembers "not found" for a year. A world not listed sends the one-year value on those 404s too.

`ops/vps/ansible/run.sh --tags caddyfile --check --diff` previews the Caddyfile alone, against the server; without `--check --diff` it installs it and reloads Caddy.

## Live code pictures (#895, D-480)

A world listed in `ks_v2_live_pictures_worlds` (`group_vars/all.yml`; the `worlds_v2` role refuses any world but dev) serves live code pictures: model-written programs that the reader's browser runs in a sandboxed frame. Three things follow from the list, and nothing else:

1. **The app's policy** names the one frame file. `{frame_src}` in `app-content-security-policy.txt` is `'none'` for every world not listed, and `https://<app host>/live-frame.html` for a listed one: the exact file, not `'self'`, so a frame cannot be sent to the app or anywhere else (the browser refuses with a `frame-src` violation).
2. **`/live-frame.html`** gets its own `handle` in that world's site, with `files/live-frame-content-security-policy.txt`: `default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts`. It has no `X-Frame-Options` (the app's `DENY` would refuse the app's own frame; `frame-ancestors 'self'` says who may frame it). The page and `live-frame.js` are files of the client export (`apps/client/public/`).
3. **`KS_LIVE_PICTURES_ENABLED=1`** in the world's settings (`worlds_v2`), so the API sends the stored programs.

The frame's policy file is also served by `serve-export.mjs`, and `apps/client/e2e/live-pictures.spec.ts` proves, under it, that a program that was never checked cannot reach the network, storage, cookies, the page or another address. `'unsafe-eval'` is there because the runner runs the program with `new Function`; it is the one thing the policy allows that a page would not.

**Stage and live do not change.** With the list empty, the rendered Caddyfile is byte for byte what it was before this feature; with `[dev]`, only the dev site differs (its app policy's `frame-src`, and the new `handle /live-frame.html`). Check with `ops/vps/ansible/run.sh --check --diff`: stage's and live's site blocks must show no change.
