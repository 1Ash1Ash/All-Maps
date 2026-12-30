// Ton unterwegs: Ansagen (Sprachausgabe des Geräts, im Browser die eingebaute) oder Signaltöne. Dazu die Texte der Hinweise und der Blitzerwarner.
import { settings } from './settings.js';
import { nativeHas, nativeSync } from './net.js';
import { oops } from './errlog.js';
import { enDist, enDur, enLane, enStep } from './english.js';

/** Drei Arten: voice = Ansagen, tone = nur Signaltöne, off = ganz stumm */
export const SOUND = { voice: ['Ansagen', 'volume-2', 'Ansagen an'], tone: ['Töne', 'audio-lines', 'Nur Signaltöne'], off: ['Stumm', 'volume-x', 'Ton ganz aus'] };
export const soundMode = () => settings.get().sound;
export const soundOn = () => soundMode() !== 'off';
export const voiceOn = () => soundMode() === 'voice';
/** Nächste Art für den Knopf in der Leiste: Ansagen → Töne → stumm */
export const nextSound = () => { const k = Object.keys(SOUND); return k[(k.indexOf(soundMode()) + 1) % k.length]; };
/** Sprache der Ansagen, unabhängig von der (deutschen) App: 'de' | 'en' */
export const LANGS = { de: ['Deutsch', 'deutsche'], en: ['Englisch', 'englische'] };
export const voiceLang = () => (settings.get().voiceLang === 'en' ? 'en' : 'de');
/** Gesprochener Text in der eingestellten Sprache */
export const vt = (de, en) => (voiceLang() === 'en' ? en : de);
/** „deutsche“ | „englische“ (Stimme), für Hinweise in der App */
export const langAdj = () => LANGS[voiceLang()][1];
export const sampleText = () => vt('In 300 Metern rechts abbiegen. So klingen die Ansagen.', 'In 300 meters, turn right. This is how the announcements sound.');
export const onText = () => vt('Ansagen an', 'Voice guidance on');
/** Auch bei ausgeschaltetem Bildschirm melden */
export const voiceBgOn = () => soundOn() && settings.get().voiceBg !== false;
/** false = auf dem Gerät gibt es keine Sprachausgabe für die eingestellte Sprache */
export const voiceAvail = () => (nativeHas('speak') ? nativeSync('speakState') !== 'none' : typeof speechSynthesis !== 'undefined');
/** Vorbereiten: das Starten der Sprachausgabe dauert auf manchen Geräten eine Sekunde */
export function voicePrepare() { if (voiceOn() && nativeHas('speak')) nativeSync('speak', '', false, ''); }
/** now = laufende Ansage abbrechen (Abbiegehinweise gehen vor); kind: Ton gleicher Wichtigkeit ('' = keiner), wenn nur Töne an sind oder die Stimme fehlt */
export function say(text, now = false, kind = '') {
  text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!text || !soundOn()) return;
  if (nativeHas('speak')) { nativeSync('speak', text, now, kind); return; }
  if (!voiceOn() || typeof speechSynthesis === 'undefined') { tone(kind); return; }
  try { if (now) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = vt('de-DE', 'en-US'); speechSynthesis.speak(u); } catch ($e) { oops($e); /* Browser ohne Sprachausgabe */ }
}
// Signaltöne im Browser; die App spielt sie selbst (gleiche Tabelle in Tones.kt): Lautstärke, scharf, dann [Hz (0 = Pause), ms] …
const TONES = {
  info: [0.35, 0, [587, 160]], turn: [0.45, 0, [659, 130], [0, 40], [880, 190]], now: [0.6, 0, [880, 100], [0, 50], [880, 100], [0, 50], [1175, 200]], warn: [0.65, 0, [784, 180], [0, 60], [587, 260]],
  exit: [0.7, 0, [659, 180], [0, 60], [784, 180], [0, 60], [1047, 320]], end: [0.5, 0, [659, 140], [0, 30], [784, 140], [0, 30], [1047, 300]],
  cam: [0.5, 1, [1175, 110], [0, 45], [1175, 110], [0, 45], [1175, 110], [0, 45], [1568, 200]], camNow: [0.6, 1, [1568, 80], [1245, 80], [1568, 80], [1245, 80], [1568, 80], [1245, 80], [1568, 80], [1245, 80], [1568, 160]],
};
let ctx = null;
/** Browser erlauben Töne erst nach einem Tippen: dabei vorbereiten */
export function toneReady() { if (nativeHas('speakTone')) return; try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch ($e) { oops($e); ctx = null; } }
/** Signalton nach Wichtigkeit: info, turn (Abbiegen kommt), now (jetzt), warn (Stau, Ausfall), exit (aussteigen), end (Ziel), cam (Blitzer), camNow (gleich da oder zu schnell) */
export function tone(kind) {
  if (!kind || !soundOn()) return;
  if (nativeHas('speakTone')) { nativeSync('speakTone', kind); return; }
  const def = TONES[kind]; if (!def || !ctx) return;
  try {
    let t = ctx.currentTime + 0.02;
    for (const [hz, ms] of def.slice(2)) {
      if (hz) {
        const o = ctx.createOscillator(), g = ctx.createGain(), e = t + ms / 1000; o.frequency.value = hz; o.type = def[1] ? 'square' : 'sine';
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(def[0] * 0.5, t + 0.008); g.gain.setValueAtTime(def[0] * 0.5, e - 0.02); g.gain.linearRampToValueAtTime(0.0001, e); o.connect(g).connect(ctx.destination); o.start(t); o.stop(e);
      }
      t += ms / 1000;
    }
  } catch ($e) { oops($e); /* ohne Ton */ }
}
/** Sprache, Art und Ausgabe der Ansagen (Einstellung) und ob man gerade im Auto fährt – beides merkt sich das Gerät auch für die Hintergrund-Dienste */
export function voiceRoute(car = true) { if (nativeHas('speakLang')) nativeSync('speakLang', voiceLang()); if (nativeHas('speakMode')) nativeSync('speakMode', soundMode()); if (nativeHas('speakOut')) nativeSync('speakOut', settings.get().voiceOut || 'auto', !!car); if (nativeHas('speakCheeky')) nativeSync('speakCheeky', settings.get().cheeky === true); }
export function voiceInfo() { try { return JSON.parse(nativeSync('speakInfo') || 'null') || {}; } catch ($e) { oops($e); return {}; } }
let trouble = '', troubleAt = 0;
/** Warum hört man nichts? 'none' = keine Stimme für die eingestellte Sprache, 'mute' = Lautstärke 0, 'low' = kaum hörbar, '' = alles gut. Fragt höchstens alle 3 s nach */
export function voiceTrouble() {
  const now = Date.now(); if (!soundOn() || !nativeHas('speakInfo')) return '';
  if (Math.abs(now - troubleAt) > 3000) { troubleAt = now; const x = voiceInfo(); trouble = x.state === 'none' && voiceOn() ? 'none' : x.vol === 0 ? 'mute' : x.vol <= 15 ? 'low' : ''; }
  return trouble;
}
/** Sprache der Ansagen umschalten: Das Handy sucht sich gleich eine passende Stimme */
export function setVoiceLang(l, car) { settings.set({ voiceLang: l === 'en' ? 'en' : 'de' }); troubleAt = 0; hush(); voiceRoute(car); voicePrepare(); }
/** Gibt es für die andere Sprache eine Stimme auf dem Handy, obwohl für die eingestellte keine da ist? '' | 'de' | 'en' */
export function otherLang(x = voiceInfo()) { const o = voiceLang() === 'en' ? 'de' : 'en'; return x.state === 'none' && nativeHas('speakLang') && (x.found || []).some((f) => f[o]) ? o : ''; }
export function voiceFix(kind) { troubleAt = 0; nativeSync(kind === 'none' ? 'speakInstall' : 'speakLouder'); }
/** Warum gibt es keine Stimme für die eingestellte Sprache? Je gefundener Sprachausgabe ein Satz (Klartext) */
export function voiceWhy(x = voiceInfo()) {
  const l = (x.found || []).map((f) => (f.langs ? `„${f.name}“ spricht kein ${LANGS[voiceLang()][0]}, nur ${f.langs}.` : `„${f.name}“ hat keine Stimme geladen oder startet nicht.`));
  return l.length ? l : ['Auf dem Handy ist keine Sprachausgabe installiert.'];
}
// Zurück in der App: Vielleicht wurde inzwischen eine Stimme installiert oder geladen
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden && voiceOn() && nativeHas('speakState') && nativeSync('speakState') === 'none') { troubleAt = 0; voicePrepare(); } });
export function hush() { if (nativeHas('speakStop')) nativeSync('speakStop'); else try { speechSynthesis.cancel(); } catch ($e) { oops($e); /* egal */ } }

/** „300 Metern“, „einem Kilometer“, „1,5 Kilometern“ (hinter „in“) bzw. „300 meters“ */
export function spokenDist(m) {
  if (voiceLang() === 'en') return enDist(m);
  if (m < 950) { const r = m < 95 ? Math.max(10, Math.round(m / 10) * 10) : m < 290 ? Math.round(m / 50) * 50 : Math.round(m / 100) * 100; return `${r} Metern`; }
  const km = m < 9500 ? Math.round(m / 500) / 2 : Math.round(m / 1000);
  return km === 1 ? 'einem Kilometer' : `${String(km).replace('.', ',')} Kilometern`;
}
export function spokenDur(s) {
  if (voiceLang() === 'en') return enDur(s);
  const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60), r = m % 60, mi = r === 1 ? 'eine Minute' : `${r} Minuten`;
  return !h ? mi : `${h === 1 ? 'eine Stunde' : `${h} Stunden`}${r ? ` und ${mi}` : ''}`;
}
const LOWER = /^(Links|Rechts|Scharf|Halb|Geradeaus|Leicht|Am|An|Im|In|Auf|Nach|Wenden|Einfädeln|Weiter|Absteigen|Abbiegen)\b/;
/** Hinweis zum Sprechen: „rechts abbiegen, Hauptstraße, Richtung Köln“ bzw. „turn right onto Hauptstraße, toward Köln“ */
export function spokenStep(s) {
  const road = (s.way || '').replace(/([Ss])tr\.(?=\s|$|,|\))/g, '$1traße');
  if (voiceLang() === 'en') return enStep({ ...s, way: road });
  const t = s.text.replace(/\s*\((links|rechts)\)/, ' $1').replace(LOWER, (w) => w.toLowerCase()), way = road.replace(/\s*\(([^)]*)\)/, ', $1');
  return [t, way, s.dest && `Richtung ${s.dest}`].filter(Boolean).join(', ');
}
// Vorwarnung je nach Tempo (m/s); die letzte Zahl ist „jetzt“
const STAGES = {
  car: (v) => (v > 25 ? [2000, 800, Math.min(250, v * 6)] : v > 13 ? [600, Math.min(140, Math.max(60, v * 5))] : [300, Math.max(35, v * 5)]),
  bike: () => [150, 28], foot: () => [70, 14],
};
const CHAIN = { car: 200, bike: 80, foot: 40 };   // so kurz danach: nächstes Manöver gleich mit ansagen
// Hinter „In 300 Metern …“ bzw. direkt am Punkt; after: { s, last } der Schritt danach. Ankünfte werden eigens gemeldet (leerer Text)
const soon = (s, last) => (last ? vt('erreichst du dein Ziel', 'you will reach your destination') : s.stop ? `${vt('erreichst du den Zwischenstopp', 'you will reach your stop')}${s.way ? ` ${s.way}` : ''}` : spokenStep(s));
const here = (mode, s, after, last) => (last || s.stop ? '' : `${vt('Jetzt', 'Now')} ${spokenStep(s)}${after && !after.last && !after.s.stop && after.s.at - s.at < CHAIN[mode] ? `, ${vt('danach', 'then')} ${spokenStep(after.s)}` : ''}`);
/** Ansage zum Abbiegen selbst („Jetzt …“, „Now …“)? Gleiche Regel in NavVoiceService.kt */
export const isNow = (t) => /^(Jetzt|Now) /.test(t);
/** Spurhinweis zum Sprechen */
export const spokenLane = (s) => (s.lane ? vt(s.lane, enLane(s.lane)) : '');
const LANE_M = 1500;   // erst ab hier die Spur nennen (vorher sieht man sie noch nicht)
/** Alle Ansagen einer Strecke im Voraus, für den Hintergrund-Dienst */
export const stepTexts = (mode, steps) => steps.map((s, i) => { const n = steps[i + 1], last = i === steps.length - 1; return { soon: soon(s, last), here: here(mode, s, n && { s: n, last: i + 1 === steps.length - 1 }, last), lane: spokenLane(s) }; });
/**
 * Was ist jetzt anzusagen? mem: Merkzettel des letzten Hinweises (wird fortgeschrieben), s: nächster Schritt mit Nummer i,
 * d: Meter bis dahin, after: { s, last } der Schritt danach, last: s ist das Ziel, v: Tempo in m/s. Ergebnis: Text oder ''
 */
export function stepSpeech(mem, mode, { s, i, d, after, last, v }) {
  if (mem.i !== i) Object.assign(mem, { i, d: Infinity, st: Infinity, now: false });
  const st = STAGES[mode](v || 0), near = st[st.length - 1];
  if (mem.now) return '';
  if (d <= near) {
    mem.now = true; mem.d = d;
    return here(mode, s, after, last);
  }
  // höchstens so oft, wie die Stufen es vorsehen, und nie zweimal kurz hintereinander
  const stage = st.slice(0, -1).filter((x) => d <= x).pop();
  if (!stage || stage >= mem.st || d > mem.d * 0.6 || d < near * 1.6) return '';
  mem.d = d; mem.st = stage;
  const lane = d < LANE_M ? spokenLane(s) : ''; return `In ${spokenDist(d)}${vt('', ',')} ${soon(s, last)}${lane ? `. ${lane}.` : ''}`;
}
/** Ton zu einem Abbiegehinweis: weit voraus (über 1 km) keiner, sonst käme er viel zu früh. Gleiche Regel in NavVoiceService.kt */
export const stepTone = (text, s, last, d) => (isNow(text) ? 'now' : d > 1000 ? '' : last || s.stop ? 'info' : 'turn');

// ------------------------------------------------------------- Blitzerwarner (gleiche Regeln in CamWarnService.kt)
/**
 * Vorwarnstrecke in Metern: so viele Sekunden vorher bei diesem Tempo (+1 s, bis Ton und Ansage beim Punkt sind), mindestens aber der Weg,
 * den man braucht, um nach der Ansage sanft auf das erlaubte Tempo zu bremsen. v in m/s (null = unbekannt), limit in km/h (0 = unbekannt)
 */
export function camReach(sec, v, limit) {
  const s = v ?? 13.9, to = limit ? limit / 3.6 : s * 0.6;
  return Math.max(50, s * (sec + 1), s * 3.5 + Math.max(0, s * s - to * to) / 4);
}
/** „einer Sekunde“, „12 Sekunden“, ab 22 s in Fünferschritten (hinter „in“) */
export function spokenSec(t) { const n = t > 22 ? Math.round(t / 5) * 5 : Math.max(1, Math.round(t)); return n === 1 ? vt('einer Sekunde', 'one second') : `${n} ${vt('Sekunden', 'seconds')}`; }
/** Ansage zu einem Blitzer: einmal zur eingestellten Zeit und noch einmal kurz davor. said: Entfernung der letzten Ansage (0 = keine), v: m/s */
export function camSpeech(said, d, v, limit) {
  const s = v || 0, near = Math.max(40, 5 * s), kmh = Math.round(s * 3.6);
  if (said && (said <= near || d > near || d * 1.4 > said)) return '';
  const dist = s >= 3 ? spokenSec(d / s - 1) : spokenDist(d), fast = kmh > limit + 3;
  if (voiceLang() === 'en') return `${said ? 'Speed' : 'Attention, speed'} camera in ${dist}${!limit ? '' : fast ? `. You are driving ${kmh}, the limit is ${limit}` : `, the limit is ${limit}`}.`;
  return `${said ? '' : 'Achtung, '}Blitzer in ${dist}${!limit ? '' : fast ? `. Du fährst ${kmh}, erlaubt sind ${limit}` : `, erlaubt sind ${limit}`}.`;
}
