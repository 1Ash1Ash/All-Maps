// Ankunftszeit teilen: Der Text geht nur an die App, die man im Teilen-Menü des Geräts auswählt. Kein Standort, kein Link.
import { nativeHas, nativeSync } from './net.js';

const T = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }), D = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const BY = { pt: 'mit Bus & Bahn', car: 'mit dem Auto', bike: 'mit dem Fahrrad', foot: 'zu Fuß' };
/** mode: pt | car | bike | foot, to: Name des Ziels, at: Ankunft (ms), stops: offene Zwischenstopps, late: Minuten Verspätung */
export function etaText({ mode, to, at, stops = 0, late = 0, lines = [] }, now = Date.now()) {
  const day = new Date(at).toDateString() === new Date(now).toDateString() ? '' : ` am ${D.format(new Date(at))}`;
  return `Ich bin ${BY[mode] || 'unterwegs'}${BY[mode] ? ' unterwegs' : ''}${to ? ` nach: ${to}` : ''}${lines.length ? ` (${lines.join(', ')})` : ''}. Ankunft voraussichtlich${day} um ${T.format(new Date(at))} Uhr${late > 0 ? ` (+${late} min)` : ''}${stops ? `, ohne Aufenthalt ${stops === 1 ? 'am Zwischenstopp' : 'an den Zwischenstopps'}` : ''}.`;
}
/** Teilen-Menü öffnen. Ergebnis: false = ging nicht, 'copy' = stattdessen in die Zwischenablage kopiert */
export async function shareText(text) {
  if (nativeHas('share')) return nativeSync('share', text) !== false;
  try { if (navigator.share) { await navigator.share({ text }); return true; } } catch (e) { if (e?.name === 'AbortError') return true; }
  try { await navigator.clipboard.writeText(text); return 'copy'; } catch { return false; }
}
