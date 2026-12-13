#!/usr/bin/env bash
# Build the Chrome Web Store upload zip — only the extension runtime files.
# Output: dist/anamne-v<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -e "console.log(require('./manifest.json').version)")
OUT="dist/anamne-v${VERSION}.zip"
mkdir -p dist


# Explicit allowlist of runtime files (safer than excludes).
FILES=(
  manifest.json
  config.js theme.js platforms.js ui.js ui.css archive.css popup.css settings.css prompts.css archive-tools.js
  background.js inject.js claude-rest.js bridge.js picker.js
  parsers.js archive-logic.js prompt-logic.js db.js obsidian.js md.js zip.js
  popup.html popup.js
  archive.html archive.js
  settings.html settings.js search.js search-worker.js transfer.js
  prompts.html prompts.js
  icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png
)

# Verify every file exists before zipping.
for f in "${FILES[@]}"; do
  [ -f "$f" ] || { echo "MISSING: $f" >&2; exit 1; }
done

# Keep byte-identical packages across local builds and CI.
python3 - "$OUT" "${FILES[@]}" <<'PYZIP'
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_STORED
import sys
with ZipFile(sys.argv[1],"w",ZIP_STORED) as archive:
    for name in sys.argv[2:]:
        info=ZipInfo(name,(2026,1,1,0,0,0))
        info.external_attr=0o100644 << 16
        archive.writestr(info,Path(name).read_bytes())
PYZIP
echo "Built $OUT"
python3 -m zipfile -t "$OUT"
