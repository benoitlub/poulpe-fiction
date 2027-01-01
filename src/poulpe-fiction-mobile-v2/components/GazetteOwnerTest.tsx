import { useEffect, useRef, useState } from "react";
import {
  checkGazetteOwnerTest, submitGazetteOwnerTest, ownerTestLocked,
  lockOwnerTest, gazetteOwnerStatusText,
} from "../runtime/gazetteOwnerTest.mjs";

type Props = { credential: string; expiresAt: number };

// Mounted only after /private-harvests validates the existing Google session.
// No address input, credential storage, polling or automatic dispatch.
export function GazetteOwnerTest({ credential, expiresAt }: Props) {
  const [status, setStatus] = useState("unchecked");
  const [consent, setConsent] = useState(false);
  const [locked, setLocked] = useState(() => ownerTestLocked());
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const validSession = () => Boolean(credential) && Number.isSafeInteger(expiresAt) && expiresAt > Date.now();

  async function check() {
    if (busy.current || !validSession()) return;
    busy.current = true;
    setStatus("checking");
    setConsent(false);
    try {
      const result = await checkGazetteOwnerTest(credential);
      if (mounted.current) {
        setLocked(ownerTestLocked());
        setStatus(result);
      }
    } finally { busy.current = false; }
  }

  async function send() {
    if (busy.current || !validSession() || status !== "owner-test-not-requested" || !consent || locked) return;
    // Lock persistently BEFORE network attempt, even after reopening/reload.
    if (!lockOwnerTest()) { setLocked(true); return; }
    busy.current = true;
    setLocked(true);
    setConsent(false);
    setStatus("submitting");
    try {
      const result = await submitGazetteOwnerTest(credential);
      if (mounted.current) setStatus(result);
    } finally { busy.current = false; }
  }

  const inFlight = status === "checking" || status === "submitting";
  const canApprove = status === "owner-test-not-requested" && !locked;
  if (status === "owner-test-forbidden") return null;
  return <section className="pf-card" aria-label="Gazette de Blacklace · Test propriétaire" style={{ marginTop: 8 }}>
    <h3 className="pf-harvest-title">Gazette de Blacklace · Test propriétaire</h3>
    <p className="pf-meta">Contrôle privé : un seul message à ton adresse propriétaire vérifiée, aucune liste d’abonnés, aucune édition envoyée, aucun CC/BCC.</p>
    <p role="status" className="pf-meta">{status === "owner-test-not-requested" && locked
      ? "Une tentative est déjà verrouillée sur cet appareil. Vérifie ta boîte mail : aucun renvoi possible depuis ce panneau."
      : gazetteOwnerStatusText(status)}</p>
    <button className="pf-btn" type="button" onClick={() => void check()} disabled={inFlight}>
      Vérifier l’état du test
    </button>
    {canApprove && <>
      <p className="pf-meta">Objet : [TEST PROPRIÉTAIRE UNIQUEMENT] Gazette de Blacklace</p>
      <p className="pf-meta">Le message contiendra un lien de confirmation valable 48 h et un lien de retrait. Les actions se font uniquement depuis le vrai message reçu.</p>
      <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", margin: "12px 0" }}>
        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>J’autorise Gérard à m’envoyer cet unique message de test, sans abonnement réel.</span>
      </label>
      <button className="pf-btn pf-btn-primary" type="button" onClick={() => void send()} disabled={!consent}>
        Envoyer l’unique mail de test
      </button>
    </>}
  </section>;
}
