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

# packages_fit <folder>: the set is whole and this machine can take it. Changes nothing: after a
# failed dpkg, apt would refuse to install anything.
packages_fit() {
  local packages=("$1"/*.deb)
  [ -f "$1/SHA256SUMS" ] && (cd "$1" && sha256sum --check --strict --quiet SHA256SUMS) &&
    { [ "${#packages[@]}" -eq 0 ] || sudo dpkg --dry-run --install --refuse-downgrade "${packages[@]}"; }
}

# install_packages <folder>: with dpkg and not apt, which would look at the network first.
install_packages() {
  local packages=("$1"/*.deb)
  [ "${#packages[@]}" -eq 0 ] || sudo dpkg --install --refuse-downgrade "${packages[@]}"
}
