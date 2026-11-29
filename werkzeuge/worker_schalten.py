# Schaltet ein Gerät über den lokalen Worker und liest den Zustand nach.
# Aufruf: python worker_schalten.py <name> <an|aus> [wartezeit]
import json, sys, time, urllib.request
from govee_test import lies_vars

W = "http://127.0.0.1:8787"
K = lies_vars()["APP_SCHLUESSEL"].split(",")[0].strip()  # mehrere Zugänge durch Komma getrennt


def ruf(pfad, body=None):
    req = urllib.request.Request(W + pfad, data=json.dumps(body).encode() if body else None,
                                 headers={"X-App-Schluessel": K, "Content-Type": "application/json"},
                                 method="POST" if body else "GET")
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read())


def geraet(name):
    return next(g for g in ruf("/geraete")["geraete"] if g["name"] == name)


if __name__ == "__main__":
    name, ziel = sys.argv[1], sys.argv[2] == "an"
    warte = float(sys.argv[3]) if len(sys.argv) > 3 else 4
    g = geraet(name)
    print("vorher:", {k: g.get(k) for k in ("online", "an")})
    print("Befehl:", ruf("/schalten", {"id": g["id"], "an": ziel}))
    time.sleep(warte)
    print("nachher:", {k: geraet(name).get(k) for k in ("online", "an")})
