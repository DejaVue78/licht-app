// LED-App Vermittler (Cloudflare Worker)
// Hält die Zugangsdaten zu Govee und Tuya und gibt der iPhone-App
// eine einheitliche Schnittstelle:
//   GET  /geraete            alle Strips mit Zustand
//   POST /schalten {id, an?, hell?, farbe?, kelvin?}
// Jede Anfrage braucht den Kopf „X-App-Schluessel“ (einer der Werte in APP_SCHLUESSEL, durch Komma getrennt).

const GOVEE = "https://openapi.api.govee.com/router/api/v1";

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return antwort(null, 204);
    try {
      const url = new URL(req.url);
      if (url.pathname === "/") return antwort({ ok: true, dienst: "LED-App" });
      if (!berechtigt(req, env)) return antwort({ fehler: "Kein gültiger App-Schlüssel" }, 401);

      if (url.pathname === "/geraete" && req.method === "GET") {
        const [g, t] = await Promise.all([
          env.GOVEE_API_KEY ? goveeGeraete(env).catch(e => quelleFehler("govee", e)) : [],
          env.TUYA_ACCESS_ID && env.TUYA_ACCESS_SECRET ? tuyaGeraete(env).catch(e => quelleFehler("tuya", e)) : [],
        ]);
        return antwort({ geraete: [...g, ...t], zeit: Date.now() });
      }

      if (url.pathname === "/schalten" && req.method === "POST") {
        let b;
        try { b = await req.json(); } catch { return antwort({ fehler: "Ungültige Daten" }, 400); }
        const fehler = pruefeBefehl(b);
        if (fehler) return antwort({ fehler }, 400);
        const [quelle, ...rest] = b.id.split(":");
        const geraet = rest.join(":");
        if (quelle === "govee") return antwort(await goveeSchalten(env, geraet, b));
        if (quelle === "tuya") return antwort(await tuyaSchalten(env, geraet, b));
        return antwort({ fehler: "Unbekannte Quelle" }, 400);
      }
      return antwort({ fehler: "Nicht gefunden" }, 404);
    } catch (e) {
      return antwort({ fehler: String(e && e.message || e) }, 502);
    }
  },
};

// ---------- Allgemein ----------

function antwort(daten, status = 200) {
  return new Response(daten === null ? null : JSON.stringify(daten), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-App-Schluessel",
      "Cache-Control": "no-store",
    },
  });
}

function berechtigt(req, env) {
  const gegeben = req.headers.get("X-App-Schluessel") || "";
  const erlaubt = String(env.APP_SCHLUESSEL || "").split(",").map(s => s.trim()).filter(s => s.length >= 32);
  return gegeben.length >= 32 && erlaubt.some(s => gleich(s, gegeben));
}

// Vergleich ohne frühes Abbrechen
function gleich(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function pruefeBefehl(b) {
  if (!b || typeof b !== "object") return "Ungültige Daten";
  if (typeof b.id !== "string" || b.id.length > 100 || !/^(govee|tuya):/.test(b.id)) return "Ungültige Geräte-ID";
  if ("an" in b && typeof b.an !== "boolean") return "an muss wahr/falsch sein";
  if ("hell" in b && !(Number.isInteger(b.hell) && b.hell >= 1 && b.hell <= 100)) return "hell muss 1–100 sein";
  if ("farbe" in b && !(typeof b.farbe === "string" && /^#[0-9a-fA-F]{6}$/.test(b.farbe))) return "farbe muss #RRGGBB sein";
  if ("kelvin" in b && !(Number.isInteger(b.kelvin) && b.kelvin >= 2000 && b.kelvin <= 9000)) return "kelvin muss 2000–9000 sein";
  if (!["an", "hell", "farbe", "kelvin"].some(k => k in b)) return "Kein Befehl";
  return null;
}

function quelleFehler(quelle, e) {
  return [{ id: quelle + ":fehler", quelle, name: quelle === "govee" ? "Govee" : "Smart Life", fehler: String(e && e.message || e), online: false }];
}

const hex = n => "#" + Math.max(0, Math.min(0xffffff, n | 0)).toString(16).padStart(6, "0").toUpperCase();

// ---------- Govee (offizielle Cloud-API) ----------

// Gerätelisten 10 Minuten merken: neue Strips aus Govee Home / Smart Life erscheinen spätestens dann
const LISTE_MS = 10 * 60_000;
let goveeListe = null; // { zeit, daten } – Geräteliste ändert sich selten
const skala254 = new Set(["H6163"]); // Modelle, deren Zustand die Helligkeit 0–254 meldet

async function govee(env, pfad, body) {
  const r = await fetch(GOVEE + pfad, {
    method: body ? "POST" : "GET",
    headers: { "Govee-API-Key": env.GOVEE_API_KEY, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = null; }
  if (!r.ok || !j) throw new Error(`Govee ${r.status}: ${(j && j.message) || text.slice(0, 120)}`);
  return j;
}

async function goveeGeraeteListe(env) {
  if (goveeListe && Date.now() - goveeListe.zeit < LISTE_MS) return goveeListe.daten;
  const j = await govee(env, "/user/devices");
  goveeListe = { zeit: Date.now(), daten: j.data || [] };
  return goveeListe.daten;
}

async function goveeGeraete(env) {
  const liste = await goveeGeraeteListe(env);
  return Promise.all(liste.map(async g => {
    const basis = { id: `govee:${g.sku}|${g.device}`, quelle: "govee", name: g.deviceName || g.sku, modell: g.sku };
    try {
      const j = await govee(env, "/device/state", { requestId: crypto.randomUUID(), payload: { sku: g.sku, device: g.device } });
      const w = {};
      for (const c of (j.payload && j.payload.capabilities) || []) w[c.instance] = c.state && c.state.value;
      // Manche Modelle melden die Helligkeit als 0–254 statt in Prozent, auch unter 100
      // (gemessen 29.11.2026: H6163 auf 30 % gestellt meldet 79). Werte über 100 verraten die Skala ebenfalls.
      let hell = Number(w.brightness) || 0;
      if (hell > 100) skala254.add(g.sku);
      if (skala254.has(g.sku)) hell = Math.round(hell / 254 * 100);
      return {
        ...basis,
        online: w.online === true || w.online === "true",
        an: Number(w.powerSwitch) === 1,
        hell: Math.max(1, Math.min(100, hell || 1)),
        farbe: typeof w.colorRgb === "number" ? hex(w.colorRgb) : null,
        kelvin: Number(w.colorTemperatureK) || null,
        kann: { hell: true, farbe: true, weiss: true },
      };
    } catch (e) {
      return { ...basis, online: false, fehler: String(e.message || e) };
    }
  }));
}

async function goveeSchalten(env, geraet, b) {
  const [sku, device] = geraet.split("|");
  if (!sku || !device) return { fehler: "Ungültige Govee-ID" };
  const schritte = [];
  // Ausschalten zuerst, Einschalten zuletzt: ein Einschaltbefehl direkt vor der Farbe ließ die Farbe verloren gehen
  if (b.an === false) schritte.push({ type: "devices.capabilities.on_off", instance: "powerSwitch", value: 0 });
  if ("farbe" in b) schritte.push({ type: "devices.capabilities.color_setting", instance: "colorRgb", value: parseInt(b.farbe.slice(1), 16) });
  if ("kelvin" in b) schritte.push({ type: "devices.capabilities.color_setting", instance: "colorTemperatureK", value: b.kelvin });
  if ("hell" in b) schritte.push({ type: "devices.capabilities.range", instance: "brightness", value: b.hell });
  if (b.an === true) schritte.push({ type: "devices.capabilities.on_off", instance: "powerSwitch", value: 1 });
  const ergebnisse = [];
  for (const [i, capability] of schritte.entries()) {
    // Govee verschluckt Befehle, die zu dicht aufeinander folgen
    // (gemessen 29.11.2026 an H6163: 1 s Abstand verliert den zweiten Befehl, 2 s nicht)
    if (i > 0) await new Promise(r => setTimeout(r, 2200));
    const j = await govee(env, "/device/control", { requestId: crypto.randomUUID(), payload: { sku, device, capability } });
    ergebnisse.push(capability.instance + ":" + (j.msg || j.code));
  }
  return { ok: true, ergebnisse };
}

// ---------- Tuya / Smart Life (Tuya Cloud, Rechenzentrum Europa) ----------

let tuyaToken = null; // { wert, bis }

async function sha256Hex(text) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(schluessel, text) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(schluessel), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(text));
  return [...new Uint8Array(s)].map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function tuya(env, methode, pfad, body, ohneToken = false) {
  const basis = env.TUYA_ENDPOINT || "https://openapi.tuyaeu.com";
  const t = String(Date.now());
  const nonce = crypto.randomUUID();
  const inhalt = body ? JSON.stringify(body) : "";
  const zuSignieren = [methode, await sha256Hex(inhalt), "", pfad].join("\n");
  const token = ohneToken ? "" : await tuyaTokenHolen(env);
  const sign = await hmacHex(env.TUYA_ACCESS_SECRET, env.TUYA_ACCESS_ID + token + t + nonce + zuSignieren);
  const r = await fetch(basis + pfad, {
    method: methode,
    headers: {
      client_id: env.TUYA_ACCESS_ID, sign, t, nonce, sign_method: "HMAC-SHA256",
      ...(token ? { access_token: token } : {}),
      "Content-Type": "application/json",
    },
    body: inhalt || undefined,
  });
  const j = await r.json().catch(() => null);
  if (!j || !j.success) {
    if (j && (j.code === 1010 || j.code === 1011)) tuyaToken = null; // Token abgelaufen
    throw new Error(`Tuya ${j ? j.code + " " + j.msg : r.status}`);
  }
  return j.result;
}

async function tuyaTokenHolen(env) {
  if (tuyaToken && Date.now() < tuyaToken.bis) return tuyaToken.wert;
  const r = await tuya(env, "GET", "/v1.0/token?grant_type=1", null, true);
  tuyaToken = { wert: r.access_token, bis: Date.now() + (r.expire_time - 120) * 1000 };
  return tuyaToken.wert;
}

let tuyaListe = null;

async function tuyaGeraete(env) {
  if (!tuyaListe || Date.now() - tuyaListe.zeit > LISTE_MS) {
    const r = await tuya(env, "GET", "/v2.0/cloud/thing/device?page_size=20");
    const liste = Array.isArray(r) ? r : (r && r.list) || [];
    tuyaListe = { zeit: Date.now(), daten: liste };
  }
  return Promise.all(tuyaListe.daten.map(async d => {
    const basis = { id: `tuya:${d.id}`, quelle: "tuya", name: d.customName || d.name || d.id, modell: d.productName || d.category };
    // Offline-Geräte nicht abfragen: jeder Aufruf zählt gegen das Tuya-Freikontingent.
    // Der Online-Stand kommt aus der Geräteliste (bis zu 10 Minuten alt).
    if (d.isOnline === false) return { ...basis, online: false, an: false, hell: 1, farbe: null, kelvin: null };
    try {
      const w = await tuyaWerte(env, d.id);
      return { ...basis, online: d.isOnline !== false, ...tuyaLesen(w) };
    } catch (e) {
      return { ...basis, online: false, fehler: String(e.message || e) };
    }
  }));
}

// Alle Datenpunkte eines Geräts (die Standard-Statusabfrage zeigt bei Dreamlight-Strips nur den Schalter)
async function tuyaWerte(env, id) {
  const r = await tuya(env, "GET", `/v2.0/cloud/thing/${encodeURIComponent(id)}/shadow/properties`);
  return Object.fromEntries(((r && r.properties) || []).filter(p => p && p.code).map(p => [p.code, p.value]));
}

// ---------- Dreamlight-Strips (DP 51 „dreamlight_scene_mode“, Rohdaten) ----------
// Format abgeleitet aus gespeicherten Szenen und am Strip „Game“ geprüft (29.11.2026):
//   Byte 0–7  Kopf 01 C9 00 64 64 C0 00 00 (statische Szene, wie von der Smart-Life-App gespeichert)
//   Byte 8    Helligkeit 0–100
//   ab 9      Farben zu je 3 Byte: Farbton (2 Byte, 0–360), Sättigung (0–100); bis 15 Farben
const DL_KOPF = [0x01, 0xc9, 0x00, 0x64, 0x64, 0xc0, 0x00, 0x00];
const DL_FARBEN = 15;

function dlLesen(b64) {
  let b;
  try { b = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch { return null; }
  if (b.length < 12) return null;
  return { hell: b[8], h: ((b[9] << 8) | b[10]) % 360, s: Math.min(100, b[11]) };
}

function dlBauen(hell, h, s) {
  const b = [...DL_KOPF, Math.max(1, Math.min(100, hell))];
  for (let i = 0; i < DL_FARBEN; i++) b.push((h >> 8) & 255, h & 255, Math.max(0, Math.min(100, s)));
  return btoa(String.fromCharCode(...b));
}

// Tuya-Werte (v2: 10–1000) in die gemeinsame Form bringen
function tuyaLesen(w) {
  const an = Boolean(w.switch_led ?? w.led_switch ?? w.switch_1);
  // Nach dem Neukoppeln liefert die Cloud DP 51 ohne Wert (gesehen bei „PC“, 29.11.2026): trotzdem Dreamlight
  if ("dreamlight_scene_mode" in w) {
    const d = typeof w.dreamlight_scene_mode === "string" ? dlLesen(w.dreamlight_scene_mode) : null;
    return { an, hell: d ? Math.max(1, d.hell) : 100, farbe: d ? hsvHex(d.h, d.s / 100, 1) : null, kelvin: null, kann: tuyaKann(w) };
  }
  const modus = w.work_mode;
  let farbe = null, hell = 50, kelvin = null;
  const roh = w.colour_data_v2 ?? w.colour_data;
  if (modus === "colour" && roh) {
    const c = typeof roh === "string" ? safeJson(roh) : roh;
    if (c) {
      const v2 = "colour_data_v2" in w;
      farbe = hsvHex(c.h, c.s / (v2 ? 1000 : 255), 1);
      hell = Math.round(c.v / (v2 ? 1000 : 255) * 100);
    }
  } else {
    if ("bright_value_v2" in w) hell = Math.round(w.bright_value_v2 / 10);
    else if ("bright_value" in w) hell = Math.round(w.bright_value / 255 * 100);
    if ("temp_value_v2" in w) kelvin = Math.round(2700 + w.temp_value_v2 / 1000 * 3800);
  }
  return { an, hell: Math.max(1, Math.min(100, hell)), farbe, kelvin, kann: tuyaKann(w) };
}

// Was das Gerät über die Standardbefehle der Cloud kann.
// Dreamlight-Strips (EL-BSP-001) und Steckdosen melden nur den Schalter.
function tuyaKann(w) {
  if ("dreamlight_scene_mode" in w) return { hell: true, farbe: true, weiss: true };
  const farbe = "colour_data_v2" in w || "colour_data" in w;
  const hell = farbe || "bright_value_v2" in w || "bright_value" in w;
  const weiss = "temp_value_v2" in w || "bright_value_v2" in w || "bright_value" in w;
  return { hell, farbe, weiss };
}

async function tuyaSchalten(env, geraet, b) {
  if (!/^[A-Za-z0-9]{10,40}$/.test(geraet)) return { fehler: "Ungültige Tuya-ID" };
  const w = await tuyaWerte(env, geraet);
  if ("dreamlight_scene_mode" in w) return dreamlightSchalten(env, geraet, w, b);
  const v2 = "colour_data_v2" in w || "bright_value_v2" in w;
  const schalter = ["switch_led", "led_switch", "switch_1"].find(c => c in w) || "switch_led";
  const kann = tuyaKann(w);
  const befehle = [];
  if ("an" in b) befehle.push({ code: schalter, value: b.an });
  if (!kann.hell) {
    // Nur Ein/Aus möglich: Farbe/Helligkeit still übergehen, damit Gruppenbefehle trotzdem schalten
    if (!befehle.length) return { ok: true, ergebnisse: [], hinweis: "Gerät kann nur Ein/Aus" };
  } else if ("farbe" in b && kann.farbe) {
    const { h, s } = hexHsv(b.farbe);
    const hell = "hell" in b ? b.hell : tuyaLesen(w).hell;
    befehle.push({ code: "work_mode", value: "colour" });
    befehle.push({ code: v2 ? "colour_data_v2" : "colour_data", value: v2
      ? { h, s: Math.round(s * 1000), v: Math.round(hell * 10) }
      : { h, s: Math.round(s * 255), v: Math.round(hell * 2.55) } });
  } else if ("kelvin" in b && kann.weiss) {
    if ("work_mode" in w) befehle.push({ code: "work_mode", value: "white" });
    if ("temp_value_v2" in w) befehle.push({ code: "temp_value_v2", value: Math.round(Math.max(0, Math.min(1000, (b.kelvin - 2700) / 3800 * 1000))) });
    if ("hell" in b) befehle.push({ code: v2 ? "bright_value_v2" : "bright_value", value: v2 ? b.hell * 10 : Math.round(25 + b.hell / 100 * 230) });
  } else if ("hell" in b) {
    if (w.work_mode === "colour") {
      const c = safeJson(w.colour_data_v2 ?? w.colour_data) || { h: 0, s: 0 };
      befehle.push({ code: v2 ? "colour_data_v2" : "colour_data", value: { h: c.h, s: c.s, v: v2 ? b.hell * 10 : Math.round(b.hell * 2.55) } });
    } else {
      befehle.push({ code: v2 ? "bright_value_v2" : "bright_value", value: v2 ? b.hell * 10 : Math.round(25 + b.hell / 100 * 230) });
    }
  }
  if (!befehle.length) return { ok: true, ergebnisse: [], hinweis: "Gerät kann das nicht" };
  await tuya(env, "POST", `/v1.0/iot-03/devices/${geraet}/commands`, { commands: befehle });
  return { ok: true, ergebnisse: befehle.map(c => c.code) };
}

// Weißtöne als Farbe nachbilden (die Dreamlight-Strips haben keinen eigenen Weiß-Kanal im Cloud-Modell)
const KELVIN_FARBE = [[2700, "#FFD9A8"], [4000, "#FFF4E0"], [6500, "#FFFFFF"]];

async function dreamlightSchalten(env, geraet, w, b) {
  const alt = (typeof w.dreamlight_scene_mode === "string" && dlLesen(w.dreamlight_scene_mode)) || { hell: 100, h: 0, s: 0 };
  const werte = {};
  if ("an" in b) werte.switch_led = b.an;
  let { h, s } = alt, hell = alt.hell || 100, neu = false;
  if ("farbe" in b) { const c = hexHsv(b.farbe); h = c.h; s = Math.round(c.s * 100); neu = true; }
  else if ("kelvin" in b) {
    const f = KELVIN_FARBE.reduce((a, x) => Math.abs(x[0] - b.kelvin) < Math.abs(a[0] - b.kelvin) ? x : a)[1];
    const c = hexHsv(f); h = c.h; s = Math.round(c.s * 100); neu = true;
  }
  if ("hell" in b) { hell = b.hell; neu = true; }
  if (neu) werte.dreamlight_scene_mode = dlBauen(hell, h, s);
  if (!Object.keys(werte).length) return { ok: true, ergebnisse: [], hinweis: "Nichts zu tun" };
  await tuya(env, "POST", `/v2.0/cloud/thing/${geraet}/shadow/properties/issue`, { properties: JSON.stringify(werte) });
  return { ok: true, ergebnisse: Object.keys(werte) };
}

function safeJson(x) { if (typeof x !== "string") return x || null; try { return JSON.parse(x); } catch { return null; } }

function hsvHex(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return hex((Math.round(f(5) * 255) << 16) | (Math.round(f(3) * 255) << 8) | Math.round(f(1) * 255));
}

function hexHsv(farbe) {
  const n = parseInt(farbe.slice(1), 16);
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round((h * 60 + 360) % 360), s: max ? d / max : 0 };
}
