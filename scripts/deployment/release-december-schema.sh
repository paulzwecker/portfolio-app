#!/usr/bin/env bash
# Run prepare and apply on the same protected runner. A partial release is recovered
# with the applying run's saved digest and the individual immutable operator procedure.
set +x
set -euo pipefail
umask 077

fail() { echo "::error::$*" >&2; exit 1; }

agent_release=31bf9d874c2a79b9f4859bddd5728647d6d8b252
commits=(fd41c6ee4624e7f0ca02c92b083c55b153e34fce e47f5133a6771da4ab95a7ebcea1a79fbedeb1bf "${GITHUB_SHA:-}")
revisions=(4c9adf7e1632 f8194e6c2ad0 aa72d8c31e50 e723f4c18b90)
[[ $# == 1 && ( $1 == prepare || $1 == apply ) ]] || fail 'Expected prepare or apply.'
[[ ${GITHUB_REPOSITORY:-} == paulzwecker/portfolio-app && ${GITHUB_REF:-} == refs/heads/main && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]] || fail 'Expected a main-branch operator dispatch.'
[[ ${GITHUB_SHA:-} =~ ^[0-9a-f]{40}$ && ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ && ${GITHUB_RUN_ATTEMPT:-} =~ ^[0-9]+$ ]] || fail 'Invalid workflow identity.'
workspace=$(realpath "${GITHUB_WORKSPACE:?}")
temp=$(realpath "${RUNNER_TEMP:?}")
clones="$temp/december-release-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
receipts=${RELEASE_RECEIPT_DIR:-$temp/december-schema-receipts}
[[ $receipts == "$temp/december-schema-receipts" ]] || fail 'Expected a private runner receipt directory.'

verify_main() {
  [[ $(git -C "$workspace" rev-parse HEAD) == "$GITHUB_SHA" && $(gh api repos/paulzwecker/portfolio-app/git/ref/heads/main --jq .object.sha) == "$GITHUB_SHA" ]] || fail 'Reviewed main has moved.'
  git -C "$workspace" merge-base --is-ancestor "$1" "$GITHUB_SHA" || fail 'Migration code is outside reviewed main history.'
  git -C "$workspace" merge-base --is-ancestor "$agent_release" "$GITHUB_SHA" || fail 'The final migration release is outside main history.'
  git -C "$workspace" diff --quiet "$agent_release" "$GITHUB_SHA" -- apps/api/ .github/workflows/holding-return-migration.yml package.json package-lock.json .node-version .python-version scripts/{setup,process,uv}.mjs || fail 'The reviewed final migration or its tooling has changed.'
}

if [[ $1 == prepare ]]; then
  mkdir -m 700 "$clones"
  for commit in "${commits[@]}"; do
    verify_main "$commit"
    git clone --quiet --local --no-hardlinks --no-checkout "$workspace" "$clones/$commit"
    (
      cd "$clones/$commit"
      git switch --quiet -C main "$commit"
      env -u GH_TOKEN -u GITHUB_TOKEN -u DATABASE_URL -u RECOVERY_DATABASE_URL -u NEON_API_KEY npm run setup
    )
  done
  exit 0
fi

: "${DATABASE_URL:?Missing migration connection}" "${RECOVERY_DATABASE_URL:?Missing recovery connection}" "${NEON_API_KEY:?Missing control plane access}" "${GITHUB_STEP_SUMMARY:?}"
export APP_ENV=development DATABASE_TARGET_ENVIRONMENT=production DATABASE_TARGET_DATABASE=neondb DATABASE_PRODUCTION_WRITES_AUTHORIZED=false
export NEON_PROJECT_ID=blue-pond-96398788 NEON_BRANCH_ID=br-square-butterfly-bacw0rn5 NEON_ENDPOINT_ID=ep-floral-cake-bae16liy
export RECOVERY_USE_VERIFIED_BRANCH_HOST=true PGSSLROOTCERT=/etc/ssl/certs/ca-certificates.crt
mkdir -m 700 "$receipts"

check_source() {
  # The normal readonly guard requires a recovery when a hop is pending. Reuse its
  # target and schema readers to reject a partial release *before* cloning anything.
  apps/api/.venv/bin/python - "$1" "$2" <<'PY'
import sys
from portfolio_api import production_migration_preflight as guard

try:
    source, target = sys.argv[1:]
    settings = guard.Settings(_env_file=None)
    guard.validate_read_settings(settings)
    engine = guard.create_database_engine(settings, read_only=True)
    try:
        guard._verify_release_read_target(engine)
        heads = guard._current_heads(engine)
        if source != guard.PRODUCTION_BASE_REVISION or target != guard.RELEASE_HEAD:
            sys.exit("Checked-out release pins differ from the operator procedure.")
        if heads != {source} or not guard.migration_required(heads, guard.expected_heads()):
            sys.exit("Unexpected starting schema; inspect the original applying run before resuming.")
    finally:
        engine.dispose()
except Exception:
    sys.exit("Could not verify the exact production identity and starting revision.")
PY
}

create_recovery() {
  # The provider's raw response can contain credentials. Persist only validated IDs.
  python3 - "$1" "$2" <<'PY'
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

revision, receipt = sys.argv[1:]
project, parent = os.environ['NEON_PROJECT_ID'], os.environ['NEON_BRANCH_ID']
base = f'https://console.neon.tech/api/v2/projects/{project}'

def api(path, body=None):
    request = Request(base + path, data=json.dumps(body).encode() if body else None,
                      headers={'Authorization': 'Bearer ' + os.environ['NEON_API_KEY'],
                               'Content-Type': 'application/json'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)

try:
    name = f"dec-release-{revision}-{os.environ['GITHUB_RUN_ID']}-{os.environ['GITHUB_RUN_ATTEMPT']}"
    result = api('/branches', {'branch': {'name': name, 'parent_id': parent,
                 'init_source': 'parent-data'}, 'endpoints': [{'type': 'read_write'}]})
    branch = result['branch']
    endpoint, = result['endpoints']
    if (branch['project_id'] != project or branch['parent_id'] != parent or branch['name'] != name
        or branch['id'] == parent or endpoint['branch_id'] != branch['id']
        or not re.fullmatch(r'br-[a-z0-9-]+', branch['id'])
        or not re.fullmatch(r'ep-[a-z0-9-]+', endpoint['id'])):
        sys.exit('Recovery branch or compute identity mismatch.')
    Path(receipt).write_text(json.dumps({'project': project, 'parent': parent, 'branch': branch['id'],
                                        'endpoint': endpoint['id'], 'source_revision': revision}) + '\n')
    pending = {operation['id'] for operation in result['operations']}
    deadline = time.monotonic() + 240
    while pending and time.monotonic() < deadline:
        for operation_id in tuple(pending):
            if not re.fullmatch(r'[A-Za-z0-9-]+', operation_id):
                sys.exit('Invalid recovery operation ID.')
            status = api(f'/operations/{operation_id}')['operation']['status']
            if status == 'finished':
                pending.remove(operation_id)
            elif status not in {'scheduling', 'init', 'running'}:
                sys.exit('Recovery compute creation did not finish successfully.')
        if pending:
            time.sleep(3)
    if pending:
        sys.exit('Recovery compute creation timed out. Inspect the saved recovery IDs.')
except HTTPError as error:
    sys.exit(f'Neon recovery request failed (HTTP {error.code}).')
except Exception:
    sys.exit('Could not establish a fresh populated recovery branch.')
PY
}

for i in "${!commits[@]}"; do
  export EXPECTED_CHECKOUT_SHA=${commits[i]}
  source_revision=${revisions[i]}
  target=${revisions[i+1]}
  verify_main "$EXPECTED_CHECKOUT_SHA"
  cd "$clones/$EXPECTED_CHECKOUT_SHA"
  [[ $(git rev-parse HEAD) == "$EXPECTED_CHECKOUT_SHA" && $(git branch --show-current) == main && -z $(git status --porcelain --untracked-files=all) ]] || fail 'Migration checkout has changed.'
  check_source "$source_revision" "$target"
  create_recovery "$source_revision" "$receipts/$target-recovery.json"
  RECOVERY_BRANCH_ID=$(jq -er .branch "$receipts/$target-recovery.json")
  RECOVERY_ENDPOINT_ID=$(jq -er .endpoint "$receipts/$target-recovery.json")
  export RECOVERY_BRANCH_ID RECOVERY_ENDPOINT_ID
  export MIGRATION_CONFIRMATION="MIGRATE $NEON_PROJECT_ID/$NEON_BRANCH_ID/$NEON_ENDPOINT_ID/$DATABASE_TARGET_DATABASE/$source_revision->$target"
  preflight=(apps/api/.venv/bin/python -m portfolio_api.production_migration_preflight)
  "${preflight[@]}" readonly > "$receipts/$target-readonly.json"
  "${preflight[@]}" migration-preflight > "$receipts/$target-preflight.json"
  digest=$(jq -er --arg source "$source_revision" --arg target "$target" --arg sha "$EXPECTED_CHECKOUT_SHA" 'select(.checkout_sha == $sha and .production_head == $source and .repository_head == $target and .recovery_verified == "verified") | .inventory_fingerprint | select(test("^[0-9a-f]{64}$"))' "$receipts/$target-preflight.json")
  [[ $(jq -er '.inventory_fingerprint' "$receipts/$target-readonly.json") == "$digest" ]] || fail 'Primary inventory changed during preflight.'
  recovery_name="dec-release-$source_revision-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
  printf '%s UTC · `%s` → `%s` · checkout `%s` · recovery `%s` · pre-DDL inventory `%s`.\n\n' \
    "$(date -u +%FT%T)" "$source_revision" "$target" "$EXPECTED_CHECKOUT_SHA" "$recovery_name" "$digest" | tee -a "$GITHUB_STEP_SUMMARY"
  verify_main "$EXPECTED_CHECKOUT_SHA"
  # Alembic errors may include statement parameters; keep raw diagnostics out of CI.
  DATABASE_PRODUCTION_WRITES_AUTHORIZED=true npm run db:migrate > /dev/null 2>&1 || fail "Migration to $target stopped. Inspect the current revision and this run's digest before recovery."
  "${preflight[@]}" schema-check --prior-inventory "$digest" > "$receipts/$target-postcheck.log"
  # Alembic writes its metadata-check banner before the guard's final receipt.
  tail -n 1 "$receipts/$target-postcheck.log" > "$receipts/$target-postcheck.json"
  jq -e --arg sha "$EXPECTED_CHECKOUT_SHA" --arg target "$target" '(.checkout_sha == $sha and .alembic_head == $target and .prior_inventory == "preserved" and .metadata_check == "no_drift" and .immutability_triggers == "verified")' "$receipts/$target-postcheck.json" > /dev/null || fail 'Incomplete migration post-check.'
  printf '%s UTC · verified `%s`, original inventory, new empty tables and earnings immutability triggers.\n\n' \
    "$(date -u +%FT%T)" "$target" | tee -a "$GITHUB_STEP_SUMMARY"
done
