import { readFile } from "node:fs/promises";

// Existing Gérard runtime only. Public status is a fail-closed read; the
// authenticated mutations are fixed to confirmations and the exact separately
// approved illustrated v2 edition. No caller-selected edition or recipient.
const BASE = "https://blacklace-publisher-worker.benoitlubert.workers.dev";
const ORIGIN = "https://benoitlub.github.io";
const CONSENT_VERSION = "blacklace-gazette-consent-v1";
const WORKFLOW = "benoitlub/poulpe-fiction/.github/workflows/gerard-runtime.yml@refs/heads/main";
const SCHEDULE = "7 */3 * * *";
const APPROVED_ONLY_ISSUE = "blacklace-gazette-2027-01-01-v2";
const ISSUE_START = Date.parse("2026-12-31T23:00:00Z");
const ISSUE_END = Date.parse("2027-01-08T23:00:00Z");
const statusOnly = (status, sent = 0, attempts = 0) => ({ status, sent, attempts });
const NO_RETRY = new Set(["delivery-unknown-no-retry", "unavailable", "gmail-sender-unverified", "unauthorized", "invalid-request", "closed"]);

export function isNaturalGazettePass(env, event) {
  return env.GITHUB_ACTIONS === "true" &&
    env.GITHUB_REPOSITORY === "benoitlub/poulpe-fiction" &&
    env.GITHUB_REF === "refs/heads/main" &&
    env.GITHUB_WORKFLOW_REF === WORKFLOW &&
    env.GITHUB_EVENT_NAME === "schedule" &&
    env.GITHUB_RUN_ATTEMPT === "1" &&
    env.GERARD_TENTACLE === "outreach" &&
    env.GERARD_MAIL_AUTONOMY_ENABLED === "true" &&
    event?.schedule === SCHEDULE;
}

/**
 * Invoked only by the already-scheduled outreach script. No new schedule,
 * environment key, external identity, recipient, local queue or provider retry.
 * Cap of two per pass: a second distinct claim only follows a verified first
 * confirmation receipt. A closed/uncertain result stops the entire pass.
 * With exact, unexpired server approval only, one editorial attempt may follow
 * a successful confirmation phase (including an empty confirmation queue).
 * It shares the server quota and cannot be retried on uncertainty.
 */
export async function processGazetteConfirmations({
  env = process.env,
  readEvent = async path => JSON.parse(await readFile(path, "utf8")),
  getToken,
  fetcher = globalThis.fetch,
  clock = Date.now,
} = {}) {
  let event;
  // Do not open event files or make requests outside the natural schedule.
  if (!env.GITHUB_EVENT_PATH || !isNaturalGazettePass(env, {schedule:SCHEDULE})) return statusOnly("not-natural-schedule");
  try { event = await readEvent(env.GITHUB_EVENT_PATH); }
  catch { return statusOnly("schedule-unverified"); }
  if (!isNaturalGazettePass(env,event)) return statusOnly("not-natural-schedule");

  let attempts = 0, sent = 0;
  try {
    const read = await fetcher(BASE + "/api/blacklace-newsletter/status", {
      method: "GET", headers: {Origin: ORIGIN}, redirect:"error",
      cache:"no-store", credentials:"omit", signal:AbortSignal.timeout(10000),
    });
    const data = await read.json();
    if (read.status === 503 && data.status === "closed") return statusOnly("closed");
    if (read.status !== 200 || data.status !== "accepting" || data.consentVersion !== CONSENT_VERSION) return statusOnly("status-unverified");
    // OIDC getter from the unchanged, trusted existing runtime. The token is
    // memory-only; never emitted via logs, error text or a dynamic URL.
    const token = await getToken();
    if (typeof token !== "string" || !token) return statusOnly("identity-unverified");

    const issueReady = data.issueId === APPROVED_ONLY_ISSUE;
    const finishConfirmedPhase = async status => {
      const confirmed = statusOnly(status,sent,attempts);
      const time=clock();
      if(!issueReady||time<ISSUE_START||time>=ISSUE_END)return confirmed;
      // One and only one additional request. No retry on any ambiguous result.
      try {
        const response=await fetcher(BASE+"/api/gerard/newsletter/dispatch",{
          method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
          body:JSON.stringify({mode:"issue",issueId:APPROVED_ONLY_ISSUE}),redirect:"error",cache:"no-store",
          credentials:"omit",signal:AbortSignal.timeout(50000),
        });
        const outcome=await response.json();
        if(response.status===200&&outcome.status==="sent")return {...confirmed,issueStatus:"sent",issueSent:1,issueAttempts:1};
        if(response.status===200&&["no-eligible-or-cap","consent-withdrawn"].includes(outcome.status))return {...confirmed,issueStatus:outcome.status,issueSent:0,issueAttempts:1};
        if(response.status===409&&outcome.status==="edition-not-approved-or-expired")return {...confirmed,issueStatus:outcome.status,issueSent:0,issueAttempts:1};
        return {...confirmed,issueStatus:NO_RETRY.has(outcome.status)?outcome.status:"dispatch-unverified-no-retry",issueSent:0,issueAttempts:1};
      }catch{
        return {...confirmed,issueStatus:"dispatch-unverified-no-retry",issueSent:0,issueAttempts:1};
      }
    };
    for (let n = 0; n < 2; n++) {
      attempts += 1;
      const response = await fetcher(BASE + "/api/gerard/newsletter/dispatch", {
        method:"POST", headers:{Authorization:"Bearer " + token,"Content-Type":"application/json"},
        body: JSON.stringify({mode:"confirmation"}), redirect:"error", cache:"no-store",
        credentials:"omit", signal:AbortSignal.timeout(50000),
      });
      const outcome = await response.json();
      if (response.status === 200 && outcome.status === "confirmation-sent") {
        sent += 1;
        continue;
      }
      if (response.status === 200 && outcome.status === "no-eligible-or-cap") return await finishConfirmedPhase("no-eligible-or-cap");
      return statusOnly(NO_RETRY.has(outcome.status) ? outcome.status : "dispatch-unverified-no-retry",sent,attempts);
    }
    return await finishConfirmedPhase("confirmation-pass-complete");
  } catch {
    // A failed transport might have accepted a message. Never replay it here.
    return statusOnly(attempts ? "dispatch-unverified-no-retry" : "preflight-unverified",sent,attempts);
  }
}
