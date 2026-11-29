# Schickt eine einfarbige Dreamlight-Szene an einen Strip (Format aus PC/Lampe abgeleitet, 29.11.2026).
# Aufruf: python dreamlight_test.py <geraete-id> <farbton 0-360> <saettigung 0-100> <helligkeit 1-100> [kopf-hex]
import base64, hashlib, hmac, json, sys, time, uuid, urllib.request
from tuya_test import anfrage, ID, SECRET, BASIS

KOPF = "01c90064 64c00000"  # wie bei PC und Lampe gespeichert


def szene(h, s, v, kopf=KOPF, anzahl=15):
    b = bytes.fromhex(kopf.replace(" ", "")) + bytes([v])
    b += bytes([h >> 8, h & 255, s]) * anzahl
    return base64.b64encode(b).decode()


def post(pfad, body, token):
    inhalt = json.dumps(body)
    t, nonce = str(int(time.time() * 1000)), str(uuid.uuid4())
    zs = "\n".join(["POST", hashlib.sha256(inhalt.encode()).hexdigest(), "", pfad])
    sign = hmac.new(SECRET.encode(), (ID + token + t + nonce + zs).encode(), hashlib.sha256).hexdigest().upper()
    req = urllib.request.Request(BASIS + pfad, data=inhalt.encode(), method="POST", headers={
        "client_id": ID, "sign": sign, "t": t, "nonce": nonce, "sign_method": "HMAC-SHA256",
        "access_token": token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read())


if __name__ == "__main__":
    did, h, s, v = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    kopf = sys.argv[5] if len(sys.argv) > 5 else KOPF
    tok = anfrage("GET", "/v1.0/token?grant_type=1")["result"]["access_token"]
    wert = szene(h, s, v, kopf)
    werte = {"switch_led": True, "dreamlight_scene_mode": wert}
    print("sende:", base64.b64decode(wert)[:12].hex(" "), "…")
    print(post(f"/v2.0/cloud/thing/{did}/shadow/properties/issue", {"properties": json.dumps(werte)}, tok))
    time.sleep(4)
    sh = anfrage("GET", f"/v2.0/cloud/thing/{did}/shadow/properties?codes=dreamlight_scene_mode,switch_led", tok)
    for p in sh["result"]["properties"]:
        val = p["value"]
        print(" ", p["code"], base64.b64decode(val)[:12].hex(" ") + " …" if p["code"] == "dreamlight_scene_mode" else val)
