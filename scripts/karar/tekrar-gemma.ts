/**
 * Devriye, yardım, teslim ve satıcı sahneleri gerçek yerel modelle (bir buçuk dakikada durur).
 * Çalıştırma: npx tsx scripts/karar/tekrar-gemma.ts   (Ollama açık; MODEL ile başka model)
 */
import { clearEncounter, forceEncounter } from '../../src/narrator/actions';
import { patrolEncounter } from '../../src/narrator/combat';
import { custodyAsk, custodyHeard } from '../../src/narrator/custody';
import { runNarratorTurn } from '../../src/narrator/narrator';
import { answerPlayer, applyImpressions, getMinds, listenersFor, notesTold, updateMinds, WANDERERS } from '../../src/narrator/npcMind';
import { meetLocal } from '../../src/narrator/party';
import { readByWords } from '../../src/narrator/reading';
import { prog } from '../../src/narrator/skills';
import { talkLimit } from '../../src/narrator/talk';
import { durum, sehirde, yeniDunya, zihinCtx, type Dunya } from './dunya';

const gercek = globalThis.fetch;
globalThis.fetch = ((u: string, o: RequestInit) => gercek(String(u).replace(/^\/ollama/, 'http://127.0.0.1:11434'), o)) as typeof fetch;
const MODEL = process.env.MODEL ?? 'gemma4-heretic:12b';
const t0 = Date.now();

async function sahne(ad: string, kur: (w: Dunya) => void, sozler: string[]) {
  const w = yeniDunya();
  delete w.character.opening;
  kur(w);
  console.log(`\n##### ${ad}`);
  for (const soz of sozler) {
    if (Date.now() - t0 > 90_000) return console.log('(süre doldu)');
    const z = zihinCtx(w);
    updateMinds(z);
    custodyHeard(w.economy, soz);
    answerPlayer(z, soz ? readByWords(soz, listenersFor(z, soz)) : null, soz);
    const girdi = soz ? `EYLEM: ${soz}` : 'MOTOR NOTLARI:\n- Yolda biriyle karşılaştın.';
    const recent = w.history.filter((h) => h.role === 'assistant').map((h) => h.content);
    const lim = talkLimit(girdi, true, !soz, recent);
    const b = durum(w);
    const r = await runNarratorTurn(MODEL, { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never, w.history, b, girdi, undefined, '', undefined, [], lim && { limit: lim, recent });
    const metin = custodyAsk(w.economy, r.narration);
    notesTold(z);
    if (soz) applyImpressions(z, r.impressions ?? []);
    console.log(`\n> ${soz || '(karşılaşma)'}\n  not: ${b.match(/BU TUR (?:NİYETİ|CAERYTH): .{0,110}/)?.[0]}\n  ${metin.replace(/\n+/g, '\n  ')}`);
    w.history.push({ role: 'user', content: girdi }, { role: 'assistant', content: r.raw });
    w.minutes += 2;
    w.economy.lastSimMinutes = w.minutes;
  }
  clearEncounter();
}

await sahne('Devriye su verir', (w) => { w.character.needs.susuzluk = 70; forceEncounter(patrolEncounter('Altınova')); }, ['', 'Adım Kael, yolumu kaybettim.', 'Teşekkür ederim.', 'Goblinler çok mu buralarda?']);
await sahne('Teslim olmak', (w) => { w.character.money = 60; prog(w.character).bounties.push({ sid: 'altinova', amount: 200, reason: 'hırsızlık', since: w.minutes }); forceEncounter(patrolEncounter('Altınova', { bounty: 200 })); }, ['', 'Teslim oluyorum.', 'O kadar param yok.']);
await sahne('Satıcıya hayır', (w) => {
  const a = WANDERERS.find((x) => x.id === 'tuccar')!;
  const c = meetLocal(w.k, w.minutes, null as never, { ...a, race: 'insan' } as never);
  c.archetype = 'tuccar';
  c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 600 };
  getMinds()[c.id] = { stance: 'ticaret', at: w.minutes, why: '', impression: 0, asked: 1, answered: 1, dirty: false, questions: [] };
}, ['', 'Hayır, istemiyorum.', 'Anladım.']);
await sahne('Sorgu', (w) => { sehirde(w, 'yesilkoru', 'walls'); w.economy.custody = { sid: 'yesilkoru', stage: 'escort', at: w.minutes, patrol: 0, score: 0, answers: 0, bound: false }; }, ['', 'Adım Kael, insanım; ormanda uyandım.', 'Kimseyi tanımıyorum.']);
