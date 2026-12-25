#!/bin/bash
# Snapshot the family tree from Cloudflare into this repo.
# Usage: ./backup.sh   (then review and git push the changes)
#
# Set this in your environment (or copy .env.example to .env and source it):
#   export TREE_API_URL="https://<your-project>.pages.dev/api/tree"
set -euo pipefail

TREE_API_URL="${TREE_API_URL:-}"

if [[ -z "$TREE_API_URL" ]]; then
  echo "Error: TREE_API_URL must be set."
  echo "Copy .env.example to .env, fill it in, then run: source .env && ./backup.sh"
  exit 1
fi

cd "$(dirname "$0")"

curl --fail --silent --show-error --location --max-time 60 "$TREE_API_URL" -o response.json
trap 'rm -f response.json' EXIT

python3 -I - <<'PY'
import json, os, sys

with open('response.json', encoding='utf-8') as fh:
    payload = json.load(fh)

if not payload.get('exists'):
    sys.exit('API reports no stored tree — refusing to overwrite the backup.')

tree = payload['data']
persons, unions = tree.get('persons'), tree.get('unions')
if not isinstance(persons, dict) or not isinstance(unions, list):
    sys.exit('Response is not shaped like a tree — refusing to overwrite the backup.')
if not persons:
    sys.exit('Tree has no people — refusing to overwrite the backup.')

try:
    with open('albero-famiglia.json', encoding='utf-8') as fh:
        previous = len(json.load(fh).get('persons', {}))
except (OSError, ValueError):
    previous = 0
if previous and len(persons) < previous / 2 and os.environ.get('ALLOW_SHRINK') != '1':
    sys.exit(
        f'Tree shrank from {previous} to {len(persons)} people. '
        'Refusing; re-run with ALLOW_SHRINK=1 if this is real.'
    )

with open('albero-famiglia.json', 'w', encoding='utf-8') as fh:
    json.dump(tree, fh, indent=2, ensure_ascii=False)
    fh.write('\n')

print(f'Saved snapshot: {len(persons)} people, {len(unions)} unions')
PY

echo "Run: git add albero-famiglia.json && git commit -m 'Update family tree snapshot' && git push"
