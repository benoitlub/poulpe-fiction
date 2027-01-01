"""Offline Chromium UI fixtures: builds served from disk, all network intercepted.
Run: npx vite build && node scripts/copy-static-assets.mjs
     CHROMIUM=/path/to/chromium python tests/gazette_owner_browser.py
Requires Playwright and local Chromium; does not use any real Google account or mail.
"""
import json
import mimetypes
import os
import time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

DIST = (Path(__file__).resolve().parents[1] / "dist")
ORIGIN = "https://benoitlub.github.io"
BASE = ORIGIN + "/poulpe-fiction/"
API = "https://blacklace-publisher-worker.benoitlubert.workers.dev"
ENDPOINT = "/api/gerard/newsletter/owner-test"
GSI = """window.google={accounts:{id:{initialize(o){window.__fixtureGoogleCallback=o.callback},
renderButton(el){el.innerHTML='<button type="button">Google fixture</button>';el.firstChild.onclick=()=>window.__fixtureGoogleCallback({credential:'fixture-only-not-google'});}}}};"""
APPROVAL = {"consent": True, "consentVersion": "blacklace-gazette-consent-v1", "confirm": "SEND_ONE_OWNER_TEST_ONLY"}

def run(browser, layout, case):
    viewport = {"width": 390, "height": 844} if layout == "mobile" else {"width": 1280, "height": 800}
    context = browser.new_context(viewport=viewport, service_workers="block")
    page = context.new_page()
    posts = []
    statuses = []
    state = {"value": "owner-test-not-requested"}
    def responder(route):
        req = route.request
        u = urlparse(req.url)
        path = u.path
        cors = {"Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "Authorization, Content-Type",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Cache-Control": "no-store"}
        if req.url.startswith(BASE):
            p = (DIST / path.removeprefix("/poulpe-fiction/")).resolve()
            if p.is_file() and DIST in p.parents:
                mime = "application/javascript" if p.suffix in (".js", ".mjs") else (mimetypes.guess_type(p.name)[0] or "application/octet-stream")
                route.fulfill(status=200, content_type=mime, body=p.read_bytes())
            else:
                route.fulfill(status=404, body="")
            return
        if req.url == "https://accounts.google.com/gsi/client":
            route.fulfill(status=200, content_type="application/javascript", body=GSI)
            return
        if req.url.startswith(API) and (path == "/api/garden/v1/private-harvests" or path.startswith(ENDPOINT)):
            if req.method == "OPTIONS":
                route.fulfill(status=204, headers=cors, body="")
                return
            assert req.headers.get("authorization") == "Bearer fixture-only-not-google"
            assert req.headers.get("origin") == ORIGIN
            if path == "/api/garden/v1/private-harvests":
                status = 401 if case == "unauthorized" else 200
                payload = {"status":"unauthorized"} if status == 401 else {"harvests":[], "expiresAt": int(time.time()*1000)+3600000}
            elif path == ENDPOINT+"/status":
                assert req.method == "GET"
                statuses.append(1)
                if case == "closed":
                    status,payload=503,{"status":"owner-test-closed"}
                elif case == "revoked":
                    status,payload=403,{"status":"owner-test-forbidden"}
                else:
                    status,payload=200,{"status":state["value"],"testOnly":True}
            elif path == ENDPOINT:
                assert case in ("sent","unknown")
                assert req.method == "POST"
                assert json.loads(req.post_data)==APPROVAL
                posts.append(1)
                if case=="sent":
                    status,payload=200,{"status":"owner-test-confirmation-sent"}
                    state["value"]="sent"
                else:
                    # An ambiguous failure deliberately leaves status not-requested.
                    route.abort("connectionreset")
                    return
            else:
                raise AssertionError(path)
            route.fulfill(status=status, headers=cors, content_type="application/json", body=json.dumps(payload))
            return
        # All other app background requests, assets, analytics, APIs blocked.
        route.abort()
    context.route("**/*",responder)
    mode = "?mode=client&parcel=fixture" if case == "client" else "?mode=owner"
    page.goto(BASE+"mobile-v2.html"+mode, wait_until="domcontentloaded")
    page.get_by_role("navigation", name="Navigation principale").get_by_role("button", name="Récoltes", exact=True).click()
    panel = page.get_by_role("region", name="Gazette de Blacklace · Test propriétaire")
    if case=="client":
        expect(panel).to_have_count(0)
        expect(page.get_by_role("button",name="Google fixture")).to_have_count(0)
    else:
        google=page.get_by_role("button",name="Google fixture")
        expect(google).to_be_visible(timeout=10000)
        expect(panel).to_have_count(0)
        google.click()
        if case=="unauthorized":
            expect(page.get_by_text("Choisis ton compte Google propriétaire de Poulpe Fiction.")).to_be_visible()
            expect(panel).to_have_count(0)
        else:
            expect(panel).to_be_visible()
            assert len(posts)==0 and len(statuses)==0
            panel.get_by_role("button",name="Vérifier l’état du test").click()
            if case=="revoked":
                expect(panel).to_have_count(0)
            elif case=="closed":
                expect(panel.get_by_text("Le circuit isolé n’est pas ouvert. Aucun envoi possible.")).to_be_visible()
                expect(panel.get_by_role("button",name="Envoyer l’unique mail de test")).to_have_count(0)
            else:
                send=panel.get_by_role("button",name="Envoyer l’unique mail de test")
                expect(send).to_be_disabled()
                assert len(posts)==0
                checkbox=panel.get_by_role("checkbox")
                checkbox.check()
                expect(send).to_be_enabled()
                send.click()
                if case=="sent":
                    expect(panel.get_by_text("Gmail a retourné un reçu fournisseur.",exact=False)).to_be_visible()
                else:
                    expect(panel.get_by_text("Résultat d’envoi non vérifié.",exact=False)).to_be_visible()
                assert len(posts)==1
                expect(send).to_have_count(0)
                panel.get_by_role("button",name="Vérifier l’état du test").click()
                if case=="sent":
                    expect(panel.get_by_text("Un reçu fournisseur est enregistré.",exact=False)).to_be_visible()
                else:
                    expect(panel.get_by_text("Une tentative est déjà verrouillée",exact=False)).to_be_visible()
                # Close access, reauthenticate using only fixture, status refresh;
                # no second send even if server says not-requested after timeout.
                page.get_by_role("button",name="Fermer l’accès aux récoltes").click()
                expect(panel).to_have_count(0)
                page.get_by_role("button",name="Google fixture").click()
                expect(panel).to_be_visible()
                panel.get_by_role("button",name="Vérifier l’état du test").click()
                if case=="unknown":
                    expect(panel.get_by_text("Une tentative est déjà verrouillée",exact=False)).to_be_visible()
                else:
                    expect(panel.get_by_text("Un reçu fournisseur est enregistré.",exact=False)).to_be_visible()
                expect(send).to_have_count(0)
                assert len(posts)==1
    assert len(posts)==(1 if case in ("sent","unknown") else 0)
    print(f"{layout}/{case}: OK, fixture POSTs={len(posts)} (0 network), status GETs={len(statuses)}")
    context.close()

if __name__ == "__main__":
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM","/usr/bin/chromium"), args=["--no-sandbox","--disable-background-networking"])
        for layout in ("mobile","desktop"):
            for case in ("client","unauthorized","closed","revoked","sent","unknown"):
                run(browser,layout,case)
        browser.close()
