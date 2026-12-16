#!/usr/bin/env bash
# Verifies that <file> has SHA-256 <expected>. Sourced by the install scripts.
# Usage: verify_sha256 <file> <expected>
verify_sha256() {
  local file="$1" expected="$2" actual
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$file" | cut -d' ' -f1)"
  else
    actual="$(shasum -a 256 "$file" | cut -d' ' -f1)"
  fi
  if [ "$actual" != "$expected" ]; then
    echo "checksum mismatch for $file: got $actual, want $expected" >&2
    return 1
  fi
}
