// Unsichtbare Seite für Assistenten-Apps (assist.html, gestartet von AssistEngine.kt): nimmt Aufrufe an und meldet das Ergebnis zurück.
import { runTool } from './assist.js';
import { settings } from './settings.js';

const native = window.UmsichtNative, parse = (s) => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
window.__assistRun = async (id, tool, args, env) => { settings.reload(); const r = await runTool(tool, parse(args), parse(env)); native?.assistDone(id, JSON.stringify(r)); };
native?.assistReady();
