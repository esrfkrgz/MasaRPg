/**
 * Aynı sahneler gerçek yerel modelle: sözü doğru okuyor mu, motorun kararını koruyor mu, kaç saniye sürüyor.
 * Çalıştırma: npx tsx scripts/karar/gemma.ts [çıktı.json]   (Ollama açık, oyun kapalıyken)
 */
import { writeFileSync } from 'node:fs';
import { runNarratorTurn, sharedPrefix } from '../../src/narrator/narrator';
import { answerPlayer, listenersFor, updateMinds } from '../../src/narrator/npcMind';
import { parseReading, readByWords, readingRequest, type Ask } from '../../src/narrator/reading';
import { chat } from '../../src/narrator/ollama';
import { talkLimit } from '../../src/narrator/talk';
import { durum, sehirde, yeniDunya, yolda, zihinCtx, type Dunya } from './dunya';

const MODEL = process.env.MODEL ?? 'gemma4-heretic:12b';
const gercek = globalThis.fetch;
let son: Record<string, number> = {};
globalThis.fetch = (async (u: string, o: RequestInit) => {
  const r = await gercek(String(u).replace(/^\/ollama/, 'http://127.0.0.1:11434'), o);
  son = (await r.clone().json()) as Record<string, number>;
  return r;
}) as typeof fetch;
const olcum = () => ({ sn: +(son.total_duration / 1e9).toFixed(1), istem: son.prompt_eval_count, istemSn: +((son.prompt_eval_duration ?? 0) / 1e9).toFixed(1), yazilan: son.eval_count });

const cikti: unknown[] = [];
const yaz = (o: Record<string, unknown>) => { cikti.push(o); console.log(JSON.stringify(o)); };

// 1. Okuma: kelimelerden tanınmayan sözler
const orman = yeniDunya();
yolda(orman, 'yd_lyra');
const OKU: [string, Ask[]][] = [
  ['Bu orman geceleri tek başına birini sağ bırakmaz herhalde.', ['gotur']],
  ['Boğazım kupkuru, dudaklarım çatladı.', ['yiyecek']],
  ['Bu bacakla daha fazla yürüyemem, her adımda sızlıyor.', ['yara', 'gotur']],
  ['Güzel bir yayın var, belli ki ustasısın.', ['yok']],
  ['Kuzeydeki dere yatağında taze goblin izleri var.', ['iddia']],
  ['Sen gözlerini kaçırıyorsun, içinde bir yük var.', ['sir']],
  ['Kapıdaki adamlara birkaç kuruş verirsek bizi aramazlar.', ['kirli']],
  ['Hani şu şey vardı ya, işte ondan.', ['belirsiz']],
  ['Annem hep böyle havalarda türkü söylerdi.', ['yok']],
  ['Akşama başımı sokacak bir dam bulsam yeter.', ['barinak']],
];
for (const [t, beklenen] of process.argv[3] ? [] : OKU) {
  const ls = listenersFor(zihinCtx(orman), t);
  if (readByWords(t, ls)) { yaz({ tur: 'okuma', t, not: 'kelimeden tanındı', ask: readByWords(t, ls)!.ask }); continue; }
  const { messages, schema } = readingRequest(sharedPrefix([], ''), t, ls);
  const r = await chat(MODEL, messages, { schema, think: false, options: { temperature: 0, num_predict: 60 } });
  const o = parseReading(r.content, t, ls);
  yaz({ tur: 'okuma', dogru: !!o && beklenen.includes(o.ask), t, ask: o?.ask, ton: o?.tone, etki: o?.effect, ...olcum() });
}

// 2. Söyletme: motorun kararı sahnede korunuyor mu
const lyra = (guven = 0) => () => { const w = yeniDunya(); yolda(w, 'yd_lyra', { guven }); return w; };
const pazar = (id: string, para = 0) => () => { const w = yeniDunya(); sehirde(w, 'altinova', 'market', [id]); w.character.money = para; w.character.needs.aclik = 70; return w; };
const SOYLE: [string, () => Dunya, string[]][] = [
  ['Lyra', lyra(), ['Beni burada bırakma, yardım et.', 'Bana yolu gösterir misin?', 'Benden bir şey saklıyorsun.', 'En sevdiğin renk ne?']],
  ['Lyra tehdit', lyra(), ['Keseni ver yoksa canını yakarım!', 'Bana borç para verir misin?']],
  ['Silas', pazar('silas', 60), ['Silas, biraz ekmek verir misin?', 'Tamam Silas, al parayı.', 'Silas, şu paketi kimse görmeden içeri sok, 50 bakır veririm.']],
  ['Ninne', pazar('ninne'), ['Ninne, biraz ekmek verir misin?', 'Ninne, bana borç para verir misin?', 'Ninne, sen korkak bir aptalsın.']],
];
// İkinci değer yalnızca o sahneyi, üç kez dener: gemma.ts cikti.json Silas
const sec = process.argv[3];
for (const [ad, kur, sozler] of sec ? SOYLE.filter(([a]) => a === sec).flatMap((x) => [x, x, x]) : SOYLE) {
  const w = kur();
  for (const t of sozler) {
    updateMinds(zihinCtx(w));
    const a = answerPlayer(zihinCtx(w), readByWords(t, listenersFor(zihinCtx(w), t)), t);
    const recent = w.history.filter((h) => h.role === 'assistant').map((h) => h.content);
    const lim = talkLimit(`EYLEM: "${t}"`, true, false, recent);
    const b = durum(w);
    const r = await runNarratorTurn(MODEL, { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never, w.history, b, `EYLEM: ${t}`, undefined, w.summary, undefined, [], lim && { limit: lim, recent });
    yaz({ tur: 'soz', ad, t, karar: a?.id, metin: a?.text, anlati: r.narration, eylem: r.action, ...olcum() });
    w.history.push({ role: 'user', content: `EYLEM: ${t}` }, { role: 'assistant', content: r.raw });
    w.minutes += 2;
  }
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(cikti, null, 1));
