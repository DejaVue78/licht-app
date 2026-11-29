# Testet den lokal laufenden Worker (wrangler dev) ohne zu schalten.
# Aufruf: python worker_test.py [adresse]
import json, sys, urllib.request, urllib.error
from govee_test import lies_vars

W = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
K = lies_vars()["APP_SCHLUESSEL"].split(",")[0].strip()  # mehrere Zugänge durch Komma getrennt


def ruf(pfad, schluessel=None, body=None, methode=None, roh=None):
    # Cloudflare blockt die Standardkennung „Python-urllib“ mit 403
    kopf = {"Content-Type": "application/json", "User-Agent": "licht-app-test/1.0"}
    if schluessel is not None:
        kopf["X-App-Schluessel"] = schluessel
    daten = roh if roh is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(W + pfad, data=daten, headers=kopf, method=methode or ("POST" if daten else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


fehler = 0
def soll(name, ist, erwartet):
    global fehler
    ok = ist == erwartet
    fehler += not ok
    print(("OK   " if ok else "FEHL ") + f"{name}: {ist} (erwartet {erwartet})")

soll("ohne Schlüssel", ruf("/geraete")[0], 401)
soll("falscher Schlüssel", ruf("/geraete", "x" * 64)[0], 401)
soll("kurzer Schlüssel", ruf("/geraete", K[:10])[0], 401)
st, j = ruf("/geraete", K)
soll("Geräteliste", st, 200)
for g in j.get("geraete", []):
    print("     ", {k: g.get(k) for k in ("id", "name", "online", "an", "hell", "farbe", "kelvin", "fehler")})
soll("kaputtes JSON", ruf("/schalten", K, roh=b"{kaputt")[0], 400)
soll("fremde Quelle", ruf("/schalten", K, {"id": "evil:1", "an": True})[0], 400)
soll("hell 0", ruf("/schalten", K, {"id": "govee:a|b", "hell": 0})[0], 400)
soll("hell 101", ruf("/schalten", K, {"id": "govee:a|b", "hell": 101})[0], 400)
soll("farbe falsch", ruf("/schalten", K, {"id": "govee:a|b", "farbe": "rot"})[0], 400)
soll("an als Text", ruf("/schalten", K, {"id": "govee:a|b", "an": "ja"})[0], 400)
soll("kein Befehl", ruf("/schalten", K, {"id": "govee:a|b"})[0], 400)
soll("Liste statt Objekt", ruf("/schalten", K, [1, 2])[0], 400)
soll("riesige ID", ruf("/schalten", K, {"id": "govee:" + "a" * 5000, "an": True})[0], 400)
soll("Tuya-ID mit Pfad", ruf("/schalten", K, {"id": "tuya:../../x", "an": True})[1].get("fehler") is not None, True)
soll("unbekannter Pfad", ruf("/xyz", K)[0], 404)
print("Fehler:", fehler)
sys.exit(1 if fehler else 0)
