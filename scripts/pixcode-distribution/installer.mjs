const packageDirName = "pixcode";

export function installScriptSource(baseUrl) {
  return `#!/usr/bin/env sh
set -eu

BASE_URL="\${PIXCODE_DIST_BASE_URL:-${baseUrl}}"
INSTALL_DIR="\${PIXCODE_DIST_HOME:-$HOME/.pixcode/runtime}"
BIN_DIR="\${PIXCODE_DIST_BIN_DIR:-$HOME/.local/bin}"

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "pixcode install requires $1" >&2
    exit 1
  fi
}

need_cmd node
need_cmd curl
need_cmd tar

LATEST_JSON="$(curl -fsSL "\${BASE_URL%/}/latest.json")"
VERSION="$(printf '%s' "$LATEST_JSON" | node -e "let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>process.stdout.write(JSON.parse(data).version))")"
TARBALL="$(printf '%s' "$LATEST_JSON" | node -e "let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>process.stdout.write(JSON.parse(data).tarball))")"
EXPECTED_SHA256="$(printf '%s' "$LATEST_JSON" | node -e "let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>process.stdout.write(JSON.parse(data).sha256 ?? ''))")"

# The manifest is remote input: keep version/tarball path components local and reject traversal before any write.
case "$VERSION" in
  ""|-*|.*|..|*[!A-Za-z0-9._+-]*) echo "pixcode install: invalid version in latest.json" >&2; exit 1 ;;
esac
case "$TARBALL" in
  ""|*/*|*\\\\*|*[!A-Za-z0-9._+-]*) echo "pixcode install: invalid tarball name in latest.json" >&2; exit 1 ;;
  *.tar.gz|*.tgz) ;;
  *) echo "pixcode install: tarball must be a .tar.gz archive" >&2; exit 1 ;;
esac
case "$EXPECTED_SHA256" in
  ""|*[!0-9a-f]*) echo "pixcode install: latest.json is missing a valid SHA-256" >&2; exit 1 ;;
esac
[ "\${#EXPECTED_SHA256}" -eq 64 ] || { echo "pixcode install: SHA-256 must be 64 hex characters" >&2; exit 1; }

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

ARCHIVE="$TMP_DIR/$TARBALL"
curl -fL "\${BASE_URL%/}/releases/$VERSION/$TARBALL" -o "$ARCHIVE"
ACTUAL_SHA256="$(node -e "const fs=require('node:fs'),crypto=require('node:crypto');const h=crypto.createHash('sha256');h.update(fs.readFileSync(process.argv[1]));process.stdout.write(h.digest('hex'))" "$ARCHIVE")"
[ "$ACTUAL_SHA256" = "$EXPECTED_SHA256" ] || {
  echo "pixcode install: SHA-256 mismatch for $TARBALL" >&2
  exit 1
}

# Archive members are remote input: confine them to the release root before extraction.
MEMBERS="$(tar -tzf "$ARCHIVE")"
[ -n "$MEMBERS" ] || { echo "pixcode install: release archive is empty" >&2; exit 1; }
if printf '%s\\n' "$MEMBERS" | grep -Ev '^(pixcode|pixcode/.*)$' >/dev/null; then
  echo "pixcode install: release archive contains an unsafe path" >&2
  exit 1
fi
if printf '%s\\n' "$MEMBERS" | grep -E '(^|/)\\.\\.(/|$)' >/dev/null; then
  echo "pixcode install: release archive contains an unsafe path" >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR/releases" "$BIN_DIR"
TARGET="$INSTALL_DIR/releases/$VERSION"
rm -rf "$TARGET.new"
mkdir -p "$TARGET.new"
tar -xzf "$ARCHIVE" -C "$TARGET.new"

# The updater applies the same layout contract; an archive that cannot run must not be installed.
RELEASE_DIR="$TARGET.new/${packageDirName}"
for REQUIRED in package.json agent/pixcode.cjs agent/provider/pixcode-builtin.json bin/pixcode.mjs server/entry-http.js web/index.html; do
  [ -f "$RELEASE_DIR/$REQUIRED" ] || {
    echo "pixcode install: release is missing $REQUIRED" >&2
    exit 1
  }
done
node -e "const fs=require('node:fs');const p=JSON.parse(fs.readFileSync(process.argv[1]+'/package.json','utf8'));if(p.name!=='pixcode-runtime'||p.version!==process.argv[2])process.exit(1)" "$RELEASE_DIR" "$VERSION" || {
  echo "pixcode install: release metadata does not match latest.json" >&2
  exit 1
}

rm -rf "$TARGET"
mv "$RELEASE_DIR" "$TARGET"
rm -rf "$TARGET.new"
ln -sfn "$TARGET" "$INSTALL_DIR/current"

cat > "$BIN_DIR/pixcode" <<SH
#!/usr/bin/env sh
exec node "$INSTALL_DIR/current/bin/pixcode.mjs" "\\$@"
SH
chmod +x "$BIN_DIR/pixcode"

echo "PixCode $VERSION installed."
echo "Run: pixcode (TUI) or pixcode --web (Web)"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Note: $BIN_DIR is not in PATH." ;;
esac
`;
}
