# Liest das Gerätemodell eines Dreamlight-Strips und zerlegt DP 51 (dreamlight_scene_mode) in Bytes.
import base64, json
from tuya_test import anfrage

tok = anfrage("GET", "/v1.0/token?grant_type=1")["result"]["access_token"]
_r = anfrage("GET", "/v2.0/cloud/thing/device?page_size=20", tok)["result"]
GERAETE = {d.get("customName") or d["id"]: d["id"] for d in (_r if isinstance(_r, list) else _r["list"]) if d.get("category") == "dd"}
if not GERAETE:
    raise SystemExit("Keine Dreamlight-Strips (Kategorie dd) gefunden")

m = anfrage("GET", f"/v2.0/cloud/thing/{next(iter(GERAETE.values()))}/model", tok)
if m.get("success"):
    modell = json.loads(m["result"]["model"])
    for s in modell.get("services", []):
        for p in s.get("properties", []):
            print(f"DP {p.get('abilityId'):>3} {p.get('code'):<28} {p.get('accessMode'):<3} {json.dumps(p.get('typeSpec'))[:160]}")
else:
    print("Modell:", m.get("code"), m.get("msg"))

print()
for name, did in GERAETE.items():
    sh = anfrage("GET", f"/v2.0/cloud/thing/{did}/shadow/properties?codes=dreamlight_scene_mode", tok)
    for p in sh.get("result", {}).get("properties", []):
        b = base64.b64decode(p["value"])
        print(f"{name}: {len(b)} Bytes  kopf {b[:9].hex(' ')}")
        rest = b[9:]
        farben = [(int.from_bytes(rest[i:i+2], 'big'), rest[i+2]) for i in range(0, len(rest) - 2, 3)]
        print("   Farben (H, S):", farben)
