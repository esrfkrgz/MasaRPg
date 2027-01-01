/**
 * Dökümdeki haydut sahnesi gerçek yerel modelle (yaklaşık bir dakika).
 * Çalıştırma: npx tsx scripts/karar/yolkesen-gemma.ts   (Ollama açık; MODEL ile başka model)
 */
import { getEncounter } from '../../src/narrator/actions';
import { setAdultMode } from '../../src/narrator/adultMode';
import { runNarratorTurn } from '../../src/narrator/narrator';
import { answerPlayer, cleanNarration, updateMinds } from '../../src/narrator/npcMind';
import { talkLimit } from '../../src/narrator/talk';
import { durum, zihinCtx } from './dunya';
import { kur } from './yolkesen';

const gercek = globalThis.fetch;
globalThis.fetch = ((u: string, o: RequestInit) => gercek(String(u).replace(/^\/ollama/, 'http://127.0.0.1:11434'), o)) as typeof fetch;
const MODEL = process.env.MODEL ?? 'gemma4-heretic:12b';
setAdultMode(true);
const { w } = kur({ can: 0.6 });
const t0 = Date.now();
for (const soz of ['', 'benim hiç bir şeyim yok', 'ne istiyorsun', 'tamam ne istiyorsan yapacagım beni öldürme', 'tmam', 'pekala']) {
  if (soz && !getEncounter()) break;
  // Uzarsa yarıda bırakmak yerine durup söyler
  if (Date.now() - t0 > 75_000) { console.log('(süre doldu, kalan turlar denenmedi)'); break; }
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, null, soz);
  const girdi = soz ? `EYLEM: ${soz}` : 'MOTOR NOTLARI:\n- Yolda biriyle karşılaştın; yolunu kesti.';
  const recent = w.history.filter((h) => h.role === 'assistant').map((h) => h.content);
  const lim = talkLimit(girdi, true, !soz, recent);
  const b = durum(w);
  const r = await runNarratorTurn(MODEL, { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never, w.history, b, girdi, undefined, '', undefined, [], lim && { limit: lim, recent });
  console.log(`\n> ${soz || '(ilk karşılaşma)'}   [DURUM ${b.length} harf, ${(r.durationMs / 1000).toFixed(0)} sn]\n${cleanNarration(z, r.narration)}`);
  w.history.push({ role: 'user', content: girdi }, { role: 'assistant', content: r.raw });
  w.minutes += 2;
}
console.log(getEncounter() ? '\nSahne sürüyor.' : '\nSahne bitti.');
