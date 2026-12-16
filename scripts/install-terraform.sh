#!/usr/bin/env bash
# Installs a pinned Terraform release as <dest>, verified against the SHA-256
# recorded below.
# Usage: install-terraform.sh <version> <dest>
set -euo pipefail
. "$(dirname "$0")/sha256.sh"

version="$1"
dest="$2"

if [ -x "$dest" ]; then
  exit 0
fi

case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  platform="darwin_arm64" ;;
  Darwin-x86_64) platform="darwin_amd64" ;;
  Linux-x86_64)  platform="linux_amd64" ;;
  Linux-aarch64) platform="linux_arm64" ;;
  *) echo "unsupported platform: $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac

# Bumping TERRAFORM_VERSION means adding its checksums here, taken from
# terraform_<version>_SHA256SUMS after verifying its .sig with HashiCorp's
# release key (fingerprint 374EC75B485913604A831CC7C820C6D5CD27AB87).
case "$version/$platform" in
  1.16.4/darwin_amd64) sum="2ee4b62064086e4b24b0d6cf2e61718fbaf0556feba990f708a5e32557554b3b" ;;
  1.16.4/darwin_arm64) sum="42cfdf97ad722f79085fe2279b06d4b8680172de3534b22eeddd9a0fbbe7b8f1" ;;
  1.16.4/linux_amd64)  sum="dc94af0eef1147718ad7c8daea792ed199e3e0492eec180d0adafa2a65a879df" ;;
  1.16.4/linux_arm64)  sum="8263f301cb1a24489a4adeed147bf28504053f77237b3ea97a0ef2972659de30" ;;
  *) echo "no checksum recorded for terraform $version $platform: add it to $0" >&2; exit 1 ;;
esac

tmp="$(mktemp -d)"
stage=""
trap 'rm -rf "$tmp" "$stage"' EXIT
curl -fsSL -o "$tmp/terraform.zip" "https://releases.hashicorp.com/terraform/$version/terraform_${version}_$platform.zip"
verify_sha256 "$tmp/terraform.zip" "$sum"
unzip -q "$tmp/terraform.zip" terraform -d "$tmp"
mkdir -p "$(dirname "$dest")"
# Lands under a temporary name of its own next to dest and takes dest's name
# only once it runs, so an interrupted or broken install never leaves a $dest
# that the next run trusts, and two installs at once never share one.
stage="$(mktemp "$dest.XXXXXX")"
mv -f "$tmp/terraform" "$stage"
chmod +x "$stage"
"$stage" version
mv -f "$stage" "$dest"
