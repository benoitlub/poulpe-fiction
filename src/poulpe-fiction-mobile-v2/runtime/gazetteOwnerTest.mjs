// Fixed server-managed recipient, fixed approved Origin and existing verified
// Google token (memory only). No email/credential is persisted by this module.
const URL = "https://blacklace-publisher-worker.benoitlubert.workers.dev/api/gerard/newsletter/owner-test";
const LOCK = "poulpe-fiction:gazette-owner-test-v1:attempted";
const APPROVAL = Object.freeze({
  consent: true,
  consentVersion: "blacklace-gazette-consent-v1",
  confirm: "SEND_ONE_OWNER_TEST_ONLY",
});
const statuses = new Set(["owner-test-not-requested", "sending", "sent", "unknown", "confirmed", "withdrawn"]);
const notices = {
  unchecked: "Vérifie d’abord l’état auprès de Publisher.",
  checking: "Vérification en cours…",
  "owner-test-not-requested": "Le circuit de test est ouvert et aucun envoi n’est réservé.",
  "owner-test-closed": "Le circuit isolé n’est pas ouvert. Aucun envoi possible.",
  "owner-test-unavailable": "État non vérifié. Aucun envoi possible.",
  submitting: "Envoi demandé…",
  sending: "Envoi en cours ou réservé. Ne pas renvoyer ; vérifie la boîte mail.",
  sent: "Un reçu fournisseur est enregistré. Vérifie la réception réelle et les deux liens dans ta boîte mail.",
  "owner-test-confirmation-sent": "Gmail a retourné un reçu fournisseur. Vérifie la réception réelle, puis utilise les liens de confirmation et de retrait.",
  unknown: "Résultat incertain. Vérifie la boîte mail. Aucun renvoi.",
  "owner-test-unknown-no-retry": "Résultat d’envoi non vérifié. Vérifie la boîte mail. Aucun renvoi.",
  "owner-test-already-reserved": "Une tentative est déjà réservée. Vérifie son état ; aucun renvoi.",
  "owner-test-gmail-sender-unverified": "Identité Gmail de Gérard non vérifiée. Aucun renvoi depuis ce panneau.",
  confirmed: "Test confirmé depuis le message reçu. Aucun abonnement réel ; utilise son lien de retrait.",
  withdrawn: "Test retiré, jetons supprimés. Aucun abonnement réel et aucun renvoi.",
};
export function gazetteOwnerStatusText(status) {
  return notices[status] ?? notices["owner-test-unavailable"];
}
// Anonymous local mark; inaccessible storage fails closed. Server reservation is
// the authoritative cross-device/concurrent protection.
export function ownerTestLocked(storage) {
  try { return (storage ?? globalThis.localStorage).getItem(LOCK) !== null; }
  catch { return true; }
}
export function lockOwnerTest(storage) {
  try {
    const s = storage ?? globalThis.localStorage;
    if (s.getItem(LOCK) !== null) return false;
    s.setItem(LOCK, "1");
    return s.getItem(LOCK) === "1";
  } catch { return false; }
}
const options = (credential) => ({
  headers: { Authorization: "Bearer " + credential },
  cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
  signal: AbortSignal.timeout(15000),
});
export async function checkGazetteOwnerTest(credential, fetcher = globalThis.fetch) {
  if (!credential) return "owner-test-forbidden";
  try {
    const r = await fetcher(URL + "/status", options(credential));
    if (r.status === 403 || r.status === 401) return "owner-test-forbidden";
    const data = await r.json();
    if (r.status === 503 && data.status === "owner-test-closed") return "owner-test-closed";
    if (r.ok && data.testOnly === true && statuses.has(data.status)) return data.status;
  } catch { /* Fail closed, no implicit retry. */ }
  return "owner-test-unavailable";
}
export async function submitGazetteOwnerTest(credential, fetcher = globalThis.fetch) {
  if (!credential) return "owner-test-unknown-no-retry";
  try {
    const o = options(credential);
    const r = await fetcher(URL, {
      ...o, method: "POST",
      headers: { ...o.headers, "Content-Type": "application/json" },
      body: JSON.stringify(APPROVAL), signal: AbortSignal.timeout(55000),
    });
    if (r.status === 401 || r.status === 403) return "owner-test-forbidden";
    const data = await r.json();
    if (r.ok && data.status === "owner-test-confirmation-sent") return data.status;
    if (r.status === 409 && data.status === "owner-test-already-reserved") return data.status;
    if (r.status === 503 && data.status === "owner-test-gmail-sender-unverified") return data.status;
    if (r.status === 503 && data.status === "owner-test-closed") return data.status;
  } catch { /* A network failure may have happened after delivery. */ }
  return "owner-test-unknown-no-retry";
}
