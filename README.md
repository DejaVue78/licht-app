# Licht

Eine App für alle LED-Strips zuhause: Govee und Smart Life (Tuya), Ein/Aus, Farbe, Helligkeit, Weißtöne, Stimmungen. Läuft auf dem iPhone über „Zum Home-Bildschirm“, am PC im Browser.

## Aufbau

- `app/`: die App (index.html, sw.js, manifest.json, Icons), liegt auf GitHub Pages
- `worker/`: Vermittler auf Cloudflare. Er hält die Zugangsdaten und spricht mit der Govee-Cloud und der Tuya-Cloud.
- `werkzeuge/`: Prüf- und Testskripte (Python)
- `mockups/`: Entwürfe

Zugangsdaten stehen nur in `worker/.dev.vars` (lokal) und als Secrets beim Worker, nie im Repo.

## Neue Strips

Neue Strips zuerst in der Hersteller-App koppeln (Govee Home bzw. Smart Life). Spätestens nach 10 Minuten erscheinen sie in der App.

## Einrichtung auf einem Handy

1. https://dejavue78.github.io/licht-app/app/ in Safari öffnen, dann „Teilen“ und „Zum Home-Bildschirm“.
2. Die App vom Home-Bildschirm starten und den eigenen Einrichtungs-Link (`…/app/#w=<worker>&k=<schlüssel>`) oder nur den Schlüssel einfügen.

iOS gibt der Home-Bildschirm-App einen eigenen Speicher, eine Einrichtung in Safari kommt dort nicht an.

## Besonderheiten (gemessen)

- Govee: zwischen zwei Befehlen an denselben Strip mindestens 2 s Abstand, Einschalten zuletzt senden. H6163 meldet die Helligkeit als 0–254.
- Smart-Life-Dreamlight-Strips (EL-BSP-001): Farbe und Helligkeit stecken in DP 51 `dreamlight_scene_mode`. Kopf `01 C9 00 64 64 C0 00 00`, Byte 8 ist die Helligkeit (0–100), danach 15 Farben aus Farbton (2 Byte) und Sättigung (1 Byte).
- Tuya „IoT Core“ ist eine Testphase und muss regelmäßig kostenlos verlängert werden (Cloud, Cloud Services, IoT Core, Extend Trial Period). Aktuell verlängert bis **29.06.2027**, also Anfang Juni 2027 erneut beantragen.
- Tuya-API-Aufrufe zählen gegen das Freikontingent „Cloud Develop Base Resource Trial“ (laut Tuya rund 26.000 Aufrufe im Monat). Die App fragt deshalb nur alle 2 Minuten und nur bei sichtbarer App ab, Offline-Geräte gar nicht. Verbrauch unter IoT Core > My Subscriptions im Blick behalten.

## Kosten

Alles läuft kostenlos, solange nirgends eine Zahlungsart hinterlegt und kein Paket gekauft wird. Ist ein Kontingent aufgebraucht, hört der Dienst bis zum Monats- bzw. Tageswechsel auf zu antworten, es wird nichts berechnet: Cloudflare Workers Free (100.000 Anfragen am Tag), GitHub Pages (öffentliches Repo), Govee-API (kostenlos, 10.000 Anfragen am Tag), Tuya IoT Core (Testphase).
