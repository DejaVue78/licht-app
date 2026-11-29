# Prüft den Govee-API-Schlüssel nur lesend: Geräte auflisten und Zustand abfragen.
# Der Schlüssel wird aus worker/.dev.vars gelesen und nie ausgegeben.
import json, sys, uuid, urllib.request, urllib.error
from pathlib import Path

VARS = Path(__file__).resolve().parent.parent / "worker" / ".dev.vars"
BASIS = "https://openapi.api.govee.com/router/api/v1"


def lies_vars():
    werte = {}
    for zeile in VARS.read_text(encoding="utf-8").splitlines():
        zeile = zeile.strip()
        if zeile and not zeile.startswith("#") and "=" in zeile:
            k, v = zeile.split("=", 1)
            werte[k.strip()] = v.strip()
    return werte


def anfrage(pfad, schluessel, daten=None):
    req = urllib.request.Request(
        BASIS + pfad,
        data=json.dumps(daten).encode() if daten is not None else None,
        headers={"Govee-API-Key": schluessel, "Content-Type": "application/json"},
        method="POST" if daten is not None else "GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")[:300]


def main():
    schluessel = lies_vars().get("GOVEE_API_KEY", "")
    if not schluessel:
        print("GOVEE_API_KEY ist leer"); return 1
    print(f"Schlüssel gefunden ({len(schluessel)} Zeichen)")
    status, antwort = anfrage("/user/devices", schluessel)
    print("Geräteliste:", status)
    if status != 200 or not isinstance(antwort, dict):
        print(antwort); return 1
    geraete = antwort.get("data", [])
    print(f"{len(geraete)} Gerät(e)")
    for g in geraete:
        faehig = [c.get("instance") for c in g.get("capabilities", [])]
        print(f"- {g.get('deviceName')} | Modell {g.get('sku')} | Typ {g.get('type')}")
        print(f"  kann: {', '.join(faehig)}")
        st, zu = anfrage("/device/state", schluessel,
                         {"requestId": str(uuid.uuid4()), "payload": {"sku": g.get("sku"), "device": g.get("device")}})
        if st == 200 and isinstance(zu, dict):
            werte = {c.get("instance"): c.get("state", {}).get("value") for c in zu.get("payload", {}).get("capabilities", [])}
            zeige = {k: werte.get(k) for k in ("online", "powerSwitch", "brightness", "colorRgb", "colorTemperatureK") if k in werte}
            if "colorRgb" in zeige and isinstance(zeige["colorRgb"], int):
                zeige["colorRgb"] = f"#{zeige['colorRgb']:06X}"
            print(f"  Zustand: {zeige}")
        else:
            print(f"  Zustand nicht lesbar: {st} {zu}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
