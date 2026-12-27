// Unsichtbare Seite für Assistenten-Apps (assist.html, gestartet von AssistEngine.kt): nimmt Aufrufe an und meldet das Ergebnis zurück.
import { flush, oops, setup } from './errlog.js';
import { runTool } from './assist.js';
import { settings } from './settings.js';

setup({ page: 'h' });   // eigenes Protokoll, die Karte übernimmt es beim nächsten Öffnen
const native = window.UmsichtNative, parse = (s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch ($e) { oops($e); return {}; } };
window.__assistRun = async (id, tool, args, env) => { settings.reload(); const r = await runTool(tool, parse(args), parse(env)); flush(); native?.assistDone(id, JSON.stringify(r)); };
native?.assistReady();
