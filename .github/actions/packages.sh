# Sourced by the install.sh of chromium and ffmpeg: Debian packages kept in a folder from run to run.
# SHA256SUMS names every package of the set. It holds /dev/null too, because the set is empty when the
# runner image has all of it already.
shopt -s nullglob

# keep_packages <folder>: what apt has downloaded since the last `apt-get clean` becomes the set.
keep_packages() {
  rm -rf "$1" && mkdir -p "$1" &&
    find /var/cache/apt/archives -maxdepth 1 -name '*.deb' -exec cp --target-directory="$1" {} + &&
    (cd "$1" && sha256sum /dev/null *.deb > SHA256SUMS)
}

# packages_whole <folder>: nothing is missing or damaged.
packages_whole() {
  [ -f "$1/SHA256SUMS" ] && (cd "$1" && sha256sum --check --strict --quiet SHA256SUMS)
}

# install_packages <folder>: changes nothing when the packages do not fit this machine. dpkg alone would
# stop half way, and after that apt installs nothing more. So apt tries first, without its lists: it
# then knows only these files and what is installed. dpkg does the work, 7 seconds faster than apt.
install_packages() {
  local packages=("$1"/*.deb)
  [ "${#packages[@]}" -eq 0 ] || {
    apt-get -o Dir::State::Lists="$(mktemp -d)" --simulate --yes --no-remove --no-install-recommends \
      install "${packages[@]}" &&
      sudo dpkg --install "${packages[@]}"
  }
}
