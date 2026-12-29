# Role `caddy`

Caddy from its official repository: automatic HTTPS for every name, the static web app of each world from its current release, and the world's API and sockets proxied to its loopback port (#201, #228). `templates/Caddyfile.j2` is the one file it writes; edits on the server are overwritten.

## The headers of the web app

The v2 web app (an Expo export, recognised by `web/_expo/`) is sent `files/app-content-security-policy.txt` (`{socket_origin}` is the world's `wss://` host) and `X-Frame-Options: DENY`. The client's Playwright smoke serves the export with the very same file (`apps/client/e2e/serve-export.mjs`), so the smoke proves the app runs under the policy that ships.

## Caching the bundles

An existing file under `/assets/` or `/_expo/` has its content's hash in its name and is sent `Cache-Control: public, max-age=31536000, immutable`. In a world listed in `ks_missing_asset_no_store_worlds` (`group_vars/all.yml`; dev only) a file that does not exist there, or a folder, is answered with the same empty 404 and `Cache-Control: no-store`, so that no browser or cache remembers "not found" for a year. A world not listed sends the one-year value on those 404s too.

`ops/vps/ansible/run.sh --tags caddyfile --check --diff` previews the Caddyfile alone, against the server; without `--check --diff` it installs it and reloads Caddy.
