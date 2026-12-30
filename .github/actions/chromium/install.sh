#!/usr/bin/env bash
# install.sh <folder>: installs the system packages in the folder beside the browser that is already
# in Playwright's own folder. If either is missing or does not work, Playwright downloads both, and
# the packages are left in the folder.
set -euo pipefail
folder=$1
shopt -s nullglob
playwright() { pnpm --filter @knowscroll/client exec playwright "$@"; }

starts() {
  pnpm --filter @knowscroll/client exec node --input-type=module -e "
    import { chromium } from '@playwright/test';
    const browser = await chromium.launch();
    console.log('Chromium', browser.version());
    await browser.close();"
}

from_folder() {
  local packages=("$folder"/*.deb)
  [ "${#packages[@]}" -gt 0 ] &&
    sudo apt-get install --yes --no-install-recommends --no-download "${packages[@]}" &&
    starts
}

from_playwright() {
  sudo apt-get clean &&
    playwright install --with-deps chromium &&
    rm -rf "$folder" && mkdir -p "$folder" && cp /var/cache/apt/archives/*.deb "$folder" &&
    echo downloaded=true >> "$GITHUB_OUTPUT"
}

# Without the Ubuntu archive (#674, 2026-11-11) --with-deps cannot fetch packages; the runner image
# already carries Chromium's libraries, so install the browser alone and let the smoke decide.
browser_alone() {
  echo "::warning::system dependencies unavailable; installing Chromium alone"
  playwright install chromium
}

from_folder || { { from_playwright || browser_alone; } && starts; }
