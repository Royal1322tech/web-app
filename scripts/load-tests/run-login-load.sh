#!/usr/bin/env bash
# Runs the sign-in load test at 1, 10, 50 and 100 concurrent users, one after another, with a pause in
# between. Requires owner authorization, monitoring and dedicated accounts: see k6-login.js.
set -euo pipefail
: "${K6_AUTHORIZED:?Set K6_AUTHORIZED=yes only for an authorized environment}"
: "${BASE_URL:?}"; : "${ACCOUNTS:?}"
mkdir -p load-results
for users in 1 10 50 100; do
  USERS=$users k6 run --summary-export "load-results/login-$users.json" "$(dirname "$0")/k6-login.js"
  sleep 60
done
