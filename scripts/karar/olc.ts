/**
 * Modele giden metnin uzunluğu (harf). Çalıştırma: npx tsx scripts/karar/olc.ts [kayıt dosyası]
 * Bir sürümden ötekine karşılaştırmak için aynı sahneler kullanılır.
 */
import { durum, kayittan, sehirde, yeniDunya, yolda, zihinCtx, type Dunya } from './dunya';
import { answerPlayer, describeMinds, listenersFor, updateMinds } from '../../src/narrator/npcMind';
import { readByWords } from '../../src/narrator/reading';
import { runNarratorTurn } from '../../src/narrator/narrator';
import { talkLimit } from '../../src/narrator/talk';

let son: { messages: { role: string; content: string }[]; format?: object } = { messages: [] };
globalThis.fetch = (async (_u: string, o: RequestInit) => {
  son = JSON.parse(String(o.body));
  return new Response(JSON.stringify({ message: { content: '{"hareket":"","replikler":[],"anlati":"x"}' } }));
}) as typeof fetch;

const SAHNE: [string, () => Dunya, string][] = [
  ['yolda Lyra', () => { const w = yeniDunya(); yolda(w, 'yd_lyra'); return w; }, 'Beni burada bırakma, yardım et.'],
  ['yolda iki kişi', () => { const w = yeniDunya(); yolda(w, 'yd_lyra'); yolda(w, 'yd_aurek'); return w; }, 'Bana yolu gösterir misin?'],
  ['pazarda Ninne', () => { const w = yeniDunya(); sehirde(w, 'altinova', 'market', ['ninne']); return w; }, 'Ninne, bana biraz ekmek verir misin?'],
  ['handa sohbet', () => { const w = yeniDunya(); sehirde(w, 'altinova', 'tavern', ['haldor']); return w; }, 'Haldor, buralarda ne konuşuluyor?'],
];
if (process.argv[2]) SAHNE.push(['kayıt', () => kayittan(process.argv[2]), "Lyra'ya soruyorum: beni şehre götürür müsün?"]);

for (const [ad, kur, soz] of SAHNE) {
  const w = kur();
  updateMinds(zihinCtx(w));
  answerPlayer(zihinCtx(w), readByWords(soz, listenersFor(zihinCtx(w), soz)), soz);
  const b = durum(w);
  const recent = w.history.filter((h) => h.role === 'assistant').map((h) => h.content);
  const lim = talkLimit(`EYLEM: ${soz}`, true, false, recent);
  await runNarratorTurn('m', { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never, w.history, b, `EYLEM: ${soz}`, undefined, w.summary, undefined, [], lim && { limit: lim, recent });
  const top = son.messages.reduce((a, m) => a + m.content.length, 0);
  console.log(`${ad}: toplam ${top} · sistem ${son.messages[0].content.length} · durum ${b.length} · karar bölümü ${describeMinds(zihinCtx(w)).join('\n').length}`);
  if (process.env.GOSTER) console.log(b, '\n');
}
