/*
 * Sign-in load test (k6) for the Royal Vacation B2B API: POST /b2b/auth/login, then GET /b2b/me to
 * prove each session belongs to its own account, then POST /b2b/auth/logout to revoke the token.
 * Nothing else is called: no searches, suppliers, bookings, payments or wallet changes.
 *
 * Run ONLY against an environment the owner has authorized for load testing, with monitoring in
 * place and dedicated test accounts (one account per virtual user, never real customers):
 *
 *   K6_AUTHORIZED=yes \
 *   BASE_URL=https://staging-api.royalis.tech/api/v1 \
 *   ACCOUNTS=./accounts.json \            # [{"email":"...","password":"...","company_id":"<uuid>"}, ...]
 *   USERS=10 \                            # 1, 10, 50 or 100 concurrent users (needs as many accounts)
 *   k6 run scripts/load-tests/k6-login.js
 *
 * The same settings can be given as k6 options instead: k6 run -e USERS=10 -e ... k6-login.js
 * Keep accounts.json out of the repository. The backend's sign-in rate limits are left in place:
 * 429 replies are counted, never retried around.
 */
/* global __ENV */
import http from "k6/http";
import { check, fail, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";
import { SharedArray } from "k6/data";
import exec from "k6/execution";

if (__ENV.K6_AUTHORIZED !== "yes") fail("Set K6_AUTHORIZED=yes only for an environment the owner has authorized for load testing.");
const BASE_URL = (__ENV.BASE_URL || "").replace(/\/+$/, "");
if (!/^https:\/\/staging-api\./.test(BASE_URL) && __ENV.ALLOW_OTHER_HOST !== "yes") fail("BASE_URL must be the authorized staging API (set ALLOW_OTHER_HOST=yes for another authorized test host).");
const USERS = Number(__ENV.USERS || 1);
const accounts = new SharedArray("accounts", () => JSON.parse(open(__ENV.ACCOUNTS || "./accounts.json")));
if (accounts.length < USERS) fail(`Need ${USERS} dedicated accounts, found ${accounts.length}.`);

const loginLatency = new Trend("login_latency", true);
const meLatency = new Trend("me_latency", true);
const loginSuccess = new Rate("login_success");
const isolation = new Rate("session_isolation");
const rateLimited = new Counter("rate_limited");
const timeouts = new Counter("timeouts");

export const options = {
  scenarios: {
    sign_in: { executor: "constant-vus", vus: USERS, duration: __ENV.DURATION || "3m", gracefulStop: "30s" },
  },
  thresholds: {
    login_latency: ["p(95)<2000"],
    login_success: ["rate>=0.999"],
    session_isolation: ["rate==1"],
  },
  summaryTrendStats: ["min", "med", "p(95)", "p(99)", "max", "count"],
};

const json = { headers: { "Content-Type": "application/json", Accept: "application/json" }, timeout: "30s" };

export default function () {
  // Each virtual user always uses its own account, so sessions can't be shared between users.
  const account = accounts[(exec.vu.idInTest - 1) % USERS];
  const login = http.post(`${BASE_URL}/b2b/auth/login`, JSON.stringify({ email: account.email, password: account.password, company_id: account.company_id, channel: "website" }), { ...json, tags: { name: "login" } });
  if (login.error_code === 1050) timeouts.add(1);
  if (login.status === 429) rateLimited.add(1);
  loginLatency.add(login.timings.duration);
  const token = login.status === 200 ? login.json("access_token") : null;
  loginSuccess.add(!!token);
  if (!token) { sleep(Number(login.headers["Retry-After"] || 5)); return; }

  const me = http.get(`${BASE_URL}/b2b/me`, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, timeout: "30s", tags: { name: "me" } });
  meLatency.add(me.timings.duration);
  if (me.status === 429) rateLimited.add(1);
  isolation.add(check(me, {
    "me is 200": (r) => r.status === 200,
    "session belongs to this account": (r) => r.json("data.user.email")?.toLowerCase() === account.email.toLowerCase() && r.json("data.company.id") === account.company_id,
  }));

  http.post(`${BASE_URL}/b2b/auth/logout`, null, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, timeout: "30s", tags: { name: "logout" } });
  sleep(1 + Math.random());
}
