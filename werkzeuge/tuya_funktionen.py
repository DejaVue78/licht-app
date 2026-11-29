# Zeigt für jedes Tuya-Gerät die Standard-Funktionen und alle Datenpunkte (nur lesend).
from tuya_test import anfrage

tok = anfrage("GET", "/v1.0/token?grant_type=1")["result"]["access_token"]
r = anfrage("GET", "/v2.0/cloud/thing/device?page_size=20", tok)["result"]
for d in (r if isinstance(r, list) else r["list"]):
    did = d["id"]
    print("##", d.get("customName"), did, d.get("category"), d.get("productId"))
    sp = anfrage("GET", f"/v1.0/iot-03/devices/{did}/specification", tok)
    if sp.get("success"):
        print("   Funktionen:", [f["code"] for f in sp["result"].get("functions", [])])
    sh = anfrage("GET", f"/v2.0/cloud/thing/{did}/shadow/properties", tok)
    if sh.get("success"):
        print("   Datenpunkte:", [(p["code"], p.get("dp_id"), p["value"]) for p in sh["result"].get("properties", [])])
    else:
        print("   Datenpunkte:", sh.get("code"), sh.get("msg"))
