# Prüft den Tuya-Cloud-Zugang nur lesend: Token holen, Geräte auflisten, Zustand lesen.
# Zugangsdaten kommen aus worker/.dev.vars und werden nie ausgegeben.
import hashlib, hmac, json, sys, time, uuid, urllib.request, urllib.error
from govee_test import lies_vars

V = lies_vars()
ID, SECRET = V.get("TUYA_ACCESS_ID", ""), V.get("TUYA_ACCESS_SECRET", "")
BASIS = V.get("TUYA_ENDPOINT", "https://openapi.tuyaeu.com")


def anfrage(methode, pfad, token=""):
    t, nonce = str(int(time.time() * 1000)), str(uuid.uuid4())
    zu_signieren = "\n".join([methode, hashlib.sha256(b"").hexdigest(), "", pfad])
    sign = hmac.new(SECRET.encode(), (ID + token + t + nonce + zu_signieren).encode(), hashlib.sha256).hexdigest().upper()
    kopf = {"client_id": ID, "sign": sign, "t": t, "nonce": nonce, "sign_method": "HMAC-SHA256"}
    if token:
        kopf["access_token"] = token
    req = urllib.request.Request(BASIS + pfad, headers=kopf, method=methode)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {"success": False, "code": e.code, "msg": e.read().decode(errors="replace")[:200]}


def main():
    if not ID or not SECRET:
        print("TUYA_ACCESS_ID oder TUYA_ACCESS_SECRET ist leer"); return 1
    print(f"Access ID {len(ID)} Zeichen, Secret {len(SECRET)} Zeichen")
    j = anfrage("GET", "/v1.0/token?grant_type=1")
    if not j.get("success"):
        print("Token:", j.get("code"), j.get("msg")); return 1
    token = j["result"]["access_token"]
    print("Token: ok")
    j = anfrage("GET", "/v2.0/cloud/thing/device?page_size=20", token)
    if not j.get("success"):
        print("Geräteliste:", j.get("code"), j.get("msg")); return 1
    r = j["result"]
    liste = r if isinstance(r, list) else r.get("list", [])
    print(f"{len(liste)} Gerät(e)")
    for d in liste:
        print(f"- {d.get('customName') or d.get('name')} | Kategorie {d.get('category')} | {d.get('productName')} | online {d.get('isOnline')} | IP {d.get('ip')}")
        s = anfrage("GET", f"/v1.0/iot-03/devices/{d['id']}/status", token)
        if s.get("success"):
            print("  ", {x["code"]: x["value"] for x in s["result"]})
        else:
            print("   Zustand:", s.get("code"), s.get("msg"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
