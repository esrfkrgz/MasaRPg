/**
 * Kendi kararı (initiative.ts), yerleşim işleri ve dersler (dealings.ts), modelsiz.
 * Çalıştırma: npx tsx scripts/karar/isler.ts
 */
import { chooseAct, possibleActs, type Act } from '../../src/narrator/initiative';
import { traitsOf } from '../../src/narrator/decision';
import { dealAction, dealNow } from '../../src/narrator/dealings';
import { resolveLesson, teachersHere } from '../../src/narrator/learning';
import { answerPlayer, getMinds, initiativeFor, sceneOptions, setAct, takeMindDice, updateMinds } from '../../src/narrator/npcMind';
import { getParty } from '../../src/narrator/party';
import { resolveQuestAction } from '../../src/narrator/quests';
import { readByWords } from '../../src/narrator/reading';
import { peopleHere } from '../../src/narrator/town';
import { durum, sehirde, yeniDunya, yolda, zihinCtx, type Dunya } from './dunya';
import type { NpcQuest, QuestKind } from '../../src/npcLife';

let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 700)}`));
const niyetler = (w: Dunya) => durum(w).split('\n').filter((l: string) => l.startsWith('- ') && l.includes('BU TUR NİYETİ:'));
function tur(w: Dunya, soz = '', id = ''): string {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, soz ? readByWords(soz, [{ id, name: 'Kişi', occupation: '' }]) : null, soz);
  return niyetler(w).join('\n');
}

// --- 1. Eleme ve zar
{
  const json = (l: [string, string, string][]) => JSON.stringify({ secenekler: l.map(([tur, ne, neden]) => ({ tur, ne, neden })) });
  const a = { canLeave: false, recent: ['Baltasının ağzını biler'], hidden: ['Altınova'] };
  const el = (tur: string, ne: string) => possibleActs(json([[tur, ne, 'ilgi']]), a).length === 0;
  for (const [t, ne] of [['is', 'Oyuncuya matarasını uzatır'], ['iste', 'Ondan iki altın ister'], ['karsi', 'Kılıcını çekip saldırır'], ['oner', 'Onu Altınova kapısına çağırır'], ['git', 'Selam verip yoluna gider'], ['is', 'Baltasının ağzını biler'], ['oner', 'Ona biraz ekmek verir'], ['is', '']] as const) bekle(`elenir: ${ne}`, el(t, ne));
  const iyi = possibleActs(json([['sor', 'Geceyi nerede geçireceğini sorar', 'ilgi'], ['is', 'Yakındaki dalları keserek ateşlik hazırlar', 'is'], ['uyar', 'Ormandan gelen sese kulak kesilip uyarır', 'tehlike']]), a);
  bekle('olabilenler kalır', iyi.length === 3, JSON.stringify(iyi));
  bekle('bozuk yanıt boş döner', !possibleActs('{bozuk', a).length && !possibleActs('{"secenekler":5}', a).length && chooseAct([], { traits: traitsOf({ id: 'x', words: [] }), situation: {} }) === null);
  const say = (words: string[]) => {
    const n: Record<string, number> = { sor: 0, is: 0, uyar: 0 };
    const traits = traitsOf({ id: 'a', words });
    for (let i = 0; i < 3000; i++) n[chooseAct(iyi as Act[], { traits, situation: { ilgi: 5, is: 5, tehlike: 5, ihtiyac: 2 } })!.act.kind]++;
    return n;
  };
  const m = say(['meraklı']), t = say(['ürkek', 'temkinli']), c = say(['çalışkan', 'titiz']);
  bekle('zar kişiliğe göre ağırlıklı', m.sor > t.sor && t.uyar > m.uyar && c.is > m.is, JSON.stringify({ m, t, c }));
  bekle('hiçbir seçenek ölmez', [m, t, c].every((x) => Object.values(x).every((v) => v > 90)), JSON.stringify({ m, t, c }));
  console.log('meraklı', m, 'ürkek', t, 'çalışkan', c);
}
// --- 2. Kim ne zaman kendi kararını verir
{
  const w = yeniDunya();
  delete w.character.opening;
  const c = yolda(w, 'yd_torvin', { guven: 10 });
  c.goalKnown = false;
  tur(w);
  const m = getMinds()[c.id];
  const z = zihinCtx(w);
  const soz = 'Bugün hava güzel.';
  Object.assign(m, { stance: 'sorgula', at: w.minutes, answered: 0 });
  answerPlayer(z, null, '');
  bekle('soru soran ayrıca karar vermez', initiativeFor(z, null, '') === null);
  Object.assign(m, { stance: 'mesafeli', answered: 1, offer: undefined, effect: undefined, reply: undefined });
  const r = { ask: 'yok', tone: 'duz', effect: 0, offer: 0, to: c.id, certain: true } as const;
  answerPlayer(z, r, soz);
  const k = initiativeFor(z, r, soz);
  bekle('boşta olan kişi seçer', k?.id === c.id && !k.canLeave && k.person.includes('mizacı') && !k.person.includes(c.goal), JSON.stringify(k));
  setAct(z, c.id, { kind: 'is', text: 'Yerdeki izlere eğilip bakar', why: 'is' }, 'kendi işi');
  let n = niyetler(w);
  bekle('tek hareket', n.length === 1 && /KENDİ KARARI.*Yerdeki izlere/.test(n[0]) && !/KISA YANITLA/.test(n[0]), n.join('\n'));
  bekle('yaptığı hatırlanır', getMinds()[c.id].acts?.length === 1);
  tur(w);
  bekle('bir tur sürer', !/KENDİ KARARI/.test(niyetler(w).join()));
  const cevap = { ...r, ask: 'yol' } as const;
  answerPlayer(z, cevap, 'Bana yolu gösterir misin?');
  bekle('cevap veren ayrıca karar vermez', initiativeFor(z, cevap, 'Bana yolu gösterir misin?') === null);
  const w2 = yeniDunya();
  delete w2.character.opening;
  const y = getParty().companions.yd_rowan;
  y.status = 'partide'; y.roadSpot = null;
  const z2 = zihinCtx(w2);
  const kim = [1, 2, 3, 4, 5, 6].map(() => { answerPlayer(z2, null, ''); const q = initiativeFor(z2, null, ''); if (q) setAct(z2, q.id, { kind: 'is', text: `iş ${Math.random()}`, why: 'is' }, ''); return q ? 1 : 0; });
  bekle('sessizlikte yoldaş ara sıra söze girer', kim.join('') === '001001' || /1/.test(kim.join('')) && !/11/.test(kim.join('')), kim.join(''));
  for (let i = 0; i < 4; i++) { answerPlayer(z2, null, ''); const q = initiativeFor(z2, null, ''); if (q) { setAct(z2, q.id, { kind: 'is', text: 'Kamp yerine bakar', why: 'is' }, ''); break; } }
  n = niyetler(w2);
  bekle('yoldaşın hareketi anlatıcıya gider', n.some((x: string) => x.includes('yd_rowan') && x.includes('Kamp yerine')), n.join('\n'));
}
// --- 3. Yerleşim işleri
const SID = 'sogutcay';
const mekan = (w: Dunya) => {
  for (const lm of ['tavern', 'market', 'smithy', 'townhall', 'temple', 'gate', 'keep', 'healer'] as const) {
    sehirde(w, SID, lm);
    const p = peopleHere(w.economy, SID as never, lm as never);
    if (p.length) return { lm, p };
  }
  throw new Error('kimse yok');
};
function isKur(kind: QuestKind, where: 'yüz yüze' | 'pano' = 'yüz yüze') {
  const w = yeniDunya();
  delete w.character.opening;
  const { lm, p } = mekan(w);
  if (where === 'pano') sehirde(w, SID, 'tavern');
  const q: NpcQuest = { id: 9001, giverId: p[0].id, giverName: p[0].name, settlementId: SID as never, landmarkId: lm as never, concernKey: 'deneme', kind, title: 'Kayıp çan', text: 'Ağılın çanı kayboldu; sürü onsuz dağılıyor.', rewardGold: 20, postedAt: w.minutes, expiresAt: w.minutes + 9000, status: 'açık', where, dark: false, minTrust: -100 } as NpcQuest;
  w.economy.npcQuests = [q];
  const yap = (op: 'kabul' | 'ugras' | 'teslim') => resolveQuestAction(op, '9001', w.k, w.economy, w.character, w.minutes, 60, () => 0.9);
  return { w, q, yap, id: p[0].id };
}
{
  let razi = 0, yok = 0;
  for (let i = 0; i < 40; i++) {
    const { w, q, yap, id } = isKur('bul');
    const r = yap('kabul');
    bekle('iş hemen üstlenilmez', q.status === 'açık' && !!w.character.deal, r.text);
    let n = tur(w);
    bekle('önce neden', n.includes('sürü onsuz dağılıyor') && !/1 altın|gümüş/.test(n.split('BU TUR')[1]) && n.split('\n').length === 1, n);
    n = tur(w, 'Kabul ediyorum.', id);
    bekle('şartlar duyulmadan anlaşılmaz', q.status === 'açık' && /Şartları açıkça/.test(n) && /gün içinde/.test(n) && !/"gorev"|yolculuk"/.test(n), n);
    bekle('pazarlık seçeneği', sceneOptions(zihinCtx(w), ['x']).includes('Daha iyi bir ücret isterim.'));
    if (i % 2) {
      n = tur(w, 'Daha iyi bir ücret isterim.', id);
      q.rewardGold > 20 ? razi++ : yok++;
      bekle('pazarlık bir kez, zarla', takeMindDice().length === 1 && !sceneOptions(zihinCtx(w), ['x']).includes('Daha iyi bir ücret isterim.') && q.status === 'açık', n);
    }
    if (i % 4 === 0) {
      n = tur(w, 'Vazgeçtim, bu işi almıyorum.', id);
      bekle('vazgeçilir', q.status === 'açık' && /Üstelemez/.test(n), n);
      tur(w);
      bekle('görüşme kapanır', !w.character.deal);
      continue;
    }
    n = tur(w, 'Kabul ediyorum.', id);
    bekle('anlaşma', (q.status as string) === 'oyuncuda' && /ANLAŞMA/.test(n), n);
    tur(w);
    bekle('görüşme biter', !w.character.deal);
    const m0 = w.character.money;
    let ug = 0;
    while ((q.progress ?? 0) < q.need! && ug++ < 60) {
      const t = yap('ugras').text;
      bekle('aşamanın nedeni ve sonucu', /Yapmaya çalıştığın: /.test(t) && (/Oldu/.test(t) || /sonrasına geçilemez/.test(t)), t);
    }
    const kaza = q.slips ?? 0;
    yap('teslim');
    bekle('teslimde önce sorulur', w.character.money === m0 && (q.status as string) === 'oyuncuda');
    n = tur(w);
    bekle('nasıl gittiği', /nasıl gittiğini sorar/.test(n), n);
    n = tur(w, 'İşin nasıl gittiğini anlatırım.', id);
    bekle('sonuca göre ödeme', (q.status as string) === 'tamamlandı' && w.character.money > m0 && /TESLİM/.test(n) && (kaza ? true : /fazladan/.test(n)) && (kaza >= 3 && !q.shone ? /tam memnun değil/.test(n) : true), `${kaza} ${n}`);
  }
  bekle('pazarlık iki sonuç da verir', razi > 0 && yok > 0, `${razi}/${yok}`);
  const { q, yap, w } = isKur('tahsil');
  yap('kabul');
  bekle('tek seferlik iş uzamaz', (q.status as string) === 'oyuncuda' && !w.character.deal);
  yap('ugras'); q.progress = 1; yap('teslim');
  bekle('tek seferlik teslim uzamaz', (q.status as string) === 'tamamlandı', q.status);
  const p = isKur('bul');
  p.yap('kabul');
  sehirde(p.w, SID, 'gate');
  bekle('yanından ayrılınca görüşme düşer', !dealNow(p.w.character, p.w.k, p.w.minutes) && p.q.status === 'açık');
}
// --- 4. Dersler
{
  const xp = { ilk: [] as number[], ikinci: [] as number[], olmadi: [] as number[] };
  for (let i = 0; i < 150; i++) {
    const w = yeniDunya();
    delete w.character.opening;
    let t: ReturnType<typeof teachersHere>[number] | undefined;
    for (const lm of ['smithy', 'tavern', 'market', 'townhall', 'gate', 'temple']) {
      sehirde(w, SID, lm);
      t = teachersHere(w.k, w.economy, w.character).find((x) => x.mood !== 'kibirli');
      if (t) break;
    }
    if (!t) throw new Error('öğretmen yok');
    w.character.money = 500;
    const beceri = Object.keys(t.skills)[0];
    const ders = () => { const r = resolveLesson(w.k, w.economy, w.character, t!.id, beceri, false, w.minutes); w.minutes += r.minutes; return r; };
    const b = ders();
    if (!w.character.deal) { bekle('ders başlar', false, b.text); break; }
    bekle('ders başında ne ücret ne deneyim', w.character.money === 500 && b.minutes < 10 && !(w.character.prog?.skills as never)?.[beceri]?.['xp'], b.text);
    let n = tur(w);
    bekle('yoklama', /düzeyini yoklar/.test(n) && n.split('\n').length === 1, n);
    bekle('yoklamada deneme olmaz', dealAction('Gösterdiğini denerim.', w.character.deal) === null);
    n = tur(w, 'Ne bildiğimi kısaca anlatırım.', t.id);
    bekle('gösterme', /tek bir şey gösterir/.test(n) && /HAREKETİ/.test(n), n);
    n = tur(w, 'Neden öyle yaptığını sorarım.', t.id);
    bekle('soru dersi atlatmaz', w.character.deal.step === 1 && !/tek bir şey gösterir/.test(n), n);
    bekle('ücret seçerken görünür', sceneOptions(zihinCtx(w), []).some((x) => /denerim \(ders /.test(x) && dealAction(x, w.character.deal!)?.tur === 'ogren'), sceneOptions(zihinCtx(w), []).join('|'));
    bekle('deneme eylemi', dealAction('Gösterdiğini denerim.', w.character.deal)?.tur === 'ogren' && dealAction('Denemek istemiyorum.', w.character.deal) === null);
    let r = ders();
    let toplam = r.minutes;
    bekle('denemede zar ve ücret', r.diceLogs?.length === 1 && w.character.money < 500, r.text);
    const para = w.character.money;
    const ilk = !!r.diceLogs![0].success;
    if (!ilk) {
      n = tur(w);
      bekle('düzeltme', /yanlış yaptığını/.test(n), n);
      r = ders();
      toplam += r.minutes;
      bekle('ikinci deneme için para alınmaz', w.character.money === para);
    }
    bekle('ders üç saat', toplam === 180, toplam);
    n = tur(w);
    bekle('ders kapanışı', /dersi bitirir/.test(n), n);
    tur(w, 'Teşekkür ederim.', t.id);
    bekle('ders biter', !w.character.deal);
    const s = (w.character.prog?.skills as unknown as Record<string, { xp: number }>)[beceri].xp;
    (ilk ? xp.ilk : r.diceLogs![0].success ? xp.ikinci : xp.olmadi).push(s);
    if (i === 0) { ders(); bekle('aynı ustada yeniden yoklama yok', w.character.deal?.step === 1); }
  }
  const o = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
  bekle('ilerleme sonuca bağlı', o(xp.ilk) > o(xp.ikinci) && o(xp.ikinci) > o(xp.olmadi), '');
  console.log('ders', { ilk: [xp.ilk.length, o(xp.ilk)], ikinci: [xp.ikinci.length, o(xp.ikinci)], olmadi: [xp.olmadi.length, o(xp.olmadi)] });
}
console.log(`${gecen} geçti, ${kalan.length} kaldı`);
for (const k of [...new Set(kalan)].slice(0, 12)) console.log('  KALDI', k);
process.exit(kalan.length ? 1 : 0);
