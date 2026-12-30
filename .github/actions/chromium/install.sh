#!/usr/bin/env bash
# install.sh <folder>: installs the system packages in the folder beside the browser that is already
# in Playwright's own folder. If either is missing or does not work, Playwright downloads both, and
# the packages are left in the folder. The browser is tried first (the image has its libraries), so
# that nothing is installed before everything is known to be good.
set -euo pipefail
folder=$1
browsers=~/.cache/ms-playwright
source "$GITHUB_ACTION_PATH/../packages.sh"
playwright() { pnpm --filter @knowscroll/client exec playwright "$@"; }

starts() {
  pnpm --filter @knowscroll/client exec node --input-type=module -e "
    import { chromium } from '@playwright/test';
    const browser = await chromium.launch();
    console.log('Chromium', browser.version());
    await browser.close();"
}

from_folder() {
  packages_whole "$folder" && starts && install_packages "$folder"
}

# Playwright never downloads a browser again whose folder it finds, whole or not.
from_playwright() {
  rm -rf "$browsers" && sudo apt-get clean &&
    playwright install --with-deps chromium &&
    keep_packages "$folder" &&
    echo downloaded=true >> "$GITHUB_OUTPUT"
}

# Without the Ubuntu archive (#674, 2026-11-11) --with-deps cannot fetch packages; the runner image
# already carries Chromium's libraries, so install the browser alone and let the smoke decide.
browser_alone() {
  echo "::warning::Playwright could not install Chromium with its system packages (see above); installing Chromium alone"
  playwright install chromium
}

from_folder || { { from_playwright || browser_alone; } && starts; }
