#!/bin/sh
# install.sh <testnet|mainnet> <release.tgz>, as root. Goes back to the release before when the new one is not ready.
# It never touches a database.
set -eu
network=${1:?Name testnet or mainnet.}
archive=${2:?Name the release.}
case $network in testnet | mainnet) ;; *) echo "Name testnet or mainnet." >&2; exit 1 ;; esac

[ -f "$archive" ] || { echo "$archive is not there." >&2; exit 1; }

home=/srv/bowrn/$network
name=$(basename "$archive" .tgz)
release=$home/releases/$name
before=$(readlink "$home/current" || true)
port=$(sed -n 's/^BOWRN_PORT=//p' "/etc/bowrn/$network.env")

point() {
  ln -sfn "$1" "$home/next"
  mv -T "$home/next" "$home/current"
}
ready() {
  tries=0
  until curl -fsS -o /dev/null "http://127.0.0.1:${port:-4100}/readyz"; do
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || return 1
    sleep 1
  done 2>/dev/null
}

[ "$release" != "$before" ] || { echo "$name is in place already." >&2; exit 1; }
# Left behind by an install that failed. Nothing runs from it.
rm -rf "$release"
mkdir -p "$release"
tar -xzf "$archive" -C "$release" --no-same-owner
chmod -R a+rX,go-w "$release"
# Outside the release, so the notice is there even when a release is broken.
rm -rf /srv/bowrn/notice
cp -R "$release/notice" /srv/bowrn/notice
point "$release"
if [ -z "$before" ]; then
  echo "$name is in place. Create the database with \"bowrnctl $network init\", or put a restored one there."
  echo "Then run \"systemctl enable --now bowrn@$network\"."
  exit 0
fi
systemctl restart "bowrn@$network"
if ready; then
  echo "$name is running on $network."
  exit 0
fi
echo "$name did not get ready." >&2
point "$before"
systemctl restart "bowrn@$network"
echo "Back to $(basename "$before")." >&2
exit 1
