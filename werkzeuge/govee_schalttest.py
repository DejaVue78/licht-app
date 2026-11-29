# Schalttest: Govee-Strip „Licht“ ein, 5 s warten, Zustand lesen, wieder aus.
import sys, time, uuid
from govee_test import lies_vars, anfrage


def zustand(k, g):
    st, zu = anfrage("/device/state", k, {"requestId": str(uuid.uuid4()), "payload": {"sku": g["sku"], "device": g["device"]}})
    if st != 200:
        return f"{st} {zu}"
    return {c["instance"]: c.get("state", {}).get("value") for c in zu["payload"]["capabilities"] if c["instance"] in ("online", "powerSwitch", "brightness")}


def schalte(k, g, wert):
    return anfrage("/device/control", k, {"requestId": str(uuid.uuid4()), "payload": {
        "sku": g["sku"], "device": g["device"],
        "capability": {"type": "devices.capabilities.on_off", "instance": "powerSwitch", "value": wert}}})


def main():
    k = lies_vars()["GOVEE_API_KEY"]
    st, liste = anfrage("/user/devices", k)
    g = next((x for x in liste.get("data", []) if x.get("deviceName") == "Licht"), None)
    if not g:
        print("„Licht“ nicht gefunden"); return 1
    print("vorher:", zustand(k, g))
    st, a = schalte(k, g, 1); print("EIN:", st, a.get("msg") if isinstance(a, dict) else a)
    time.sleep(5)
    print("nach 5 s:", zustand(k, g))
    st, a = schalte(k, g, 0); print("AUS:", st, a.get("msg") if isinstance(a, dict) else a)
    time.sleep(2)
    print("nachher:", zustand(k, g))
    return 0


if __name__ == "__main__":
    sys.exit(main())
