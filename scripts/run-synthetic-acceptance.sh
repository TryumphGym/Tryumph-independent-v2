#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-all}" in
  providers)
    npm exec -- vitest run src/lib/qa-recording.server.test.ts src/lib/qa-livekit.server.test.ts \
      src/lib/recording-capture.server.test.ts src/lib/recordings.test.ts \
      src/lib/program-media.server.test.ts src/lib/program-assets.functions.test.ts \
      src/lib/creator-payments.server.test.ts src/lib/program-payments.server.test.ts \
      src/lib/private-payments.test.ts src/test/creator-studio.test.ts \
      src/test/spotlight-placement.test.ts src/test/live-sponsor-reporting.test.ts
    ;;
  privacy)
    npm exec -- vitest run src/test/account-deletion-requests.test.ts \
      src/test/founder-policy-foundations.test.ts src/test/backup-restore.test.ts \
      src/test/qa-restore-manifest.test.ts
    ;;
  interface)
    npm run test:e2e -- e2e/qa-fixtures.e2e.ts e2e/launch-layout.e2e.ts
    ;;
  all)
    bash "$0" providers
    bash "$0" privacy
    bash "$0" interface
    ;;
  *)
    printf '%s\n' 'Usage: bash scripts/run-synthetic-acceptance.sh [all|providers|privacy|interface]' >&2
    exit 2
    ;;
esac
