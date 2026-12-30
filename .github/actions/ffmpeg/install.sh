#!/usr/bin/env bash
# install.sh <folder>: installs ffmpeg from the packages in the folder. If there are none, or this
# machine cannot take them, it installs from Ubuntu and leaves the packages in the folder.
set -euo pipefail
folder=$1
shopt -s nullglob

# dpkg and not apt: the folder holds every package this needs, and apt would look at the network first.
from_folder() {
  local packages=("$folder"/*.deb)
  [ "${#packages[@]}" -gt 0 ] &&
    sudo dpkg --install --refuse-downgrade "${packages[@]}"
}

from_ubuntu() {
  local limits=(-o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30)
  # The runner's Azure mirror has repeatedly stalled before tests can start.
  # Keep Ubuntu signature verification and use its official archive over HTTPS.
  if test -f /etc/apt/apt-mirrors.txt; then
    printf '%s\n' 'https://archive.ubuntu.com/ubuntu/' | sudo tee /etc/apt/apt-mirrors.txt >/dev/null
  fi
  sudo apt-get clean &&
    sudo apt-get "${limits[@]}" update --error-on=any &&
    sudo apt-get "${limits[@]}" install --yes --no-install-recommends ffmpeg &&
    rm -rf "$folder" && mkdir -p "$folder" && cp /var/cache/apt/archives/*.deb "$folder" &&
    echo downloaded=true >> "$GITHUB_OUTPUT"
}

# Runners have lost DNS for every *.ubuntu.com host for hours (#674, 2026-11-11). This is a pinned
# static build from GitHub, verified by its published SHA-256, installed where the tests expect the
# system tools (/usr/bin). BtbN keeps the last build of a month for two years, and others for two weeks.
from_github() {
  local build=ffmpeg-n8.1.3-1018-g945159fc5b-linux64-gpl-8.1
  echo "::warning::Ubuntu archive unreachable; using the pinned static ffmpeg build"
  curl --fail --location --retry 3 --silent --show-error --output "$RUNNER_TEMP/$build.tar.xz" \
    "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/$build.tar.xz" &&
    echo "3bd3f0fbc19de29dc1ab395ca8539cd4f202d6a95be6a7ff7a8e2ddb966f92da  $RUNNER_TEMP/$build.tar.xz" |
      sha256sum --check --strict &&
    tar --extract --xz --file "$RUNNER_TEMP/$build.tar.xz" --directory "$RUNNER_TEMP" &&
    sudo install --mode 0755 "$RUNNER_TEMP/$build/bin/ffmpeg" "$RUNNER_TEMP/$build/bin/ffprobe" /usr/bin/
}

if ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null; then
  from_folder || from_ubuntu || from_github
fi
ffmpeg -version
ffprobe -version
