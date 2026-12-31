/**
 * Karar senaryoları: gerçek oyun modülleriyle, modelsiz. Her aşamadan sonra yeniden çalıştırılır.
 * Çalıştırma: npx tsx scripts/karar/senaryo.ts [-a]   (-a: her kararı yazdırır)
 */
import { answerTo, type AnswerFacts } from '../../src/narrator/answer';
import { TRAITS, traitsOf, type Traits } from '../../src/narrator/decision';
import { answerPlayer, applyImpressions, companionTraits, describeMinds, getMinds, listenersFor, updateMinds } from '../../src/narrator/npcMind';
import { getParty, stepParty } from '../../src/narrator/party';
import { readByWords, type Ask, type Reading } from '../../src/narrator/reading';
import { RESIDENTS } from '../../src/residents';
import { sehirde, yeniDunya, yolda, zihinCtx, type Dunya } from './dunya';

const ayrinti = process.argv.includes('-a');
let gecen = 0;
const kalan: string[] = [];
function bekle(ad: string, ok: boolean, ne = '') {
  if (ok) gecen++;
  else kalan.push(`${ad}${ne ? `: ${ne}` : ''}`);
}

// --- 1. Sözü okuma: kelimelerden. null = modele sorulur.
const OKU: [string, Ask | null, string?][] = [
  ['Bana yolu gösterir misin?', 'yol'], ['En yakın köy ne tarafta?', 'yol'], ['Kayboldum, nasıl çıkarım buradan?', 'yol'],
  ['Beni burada bırakma, yardım et.', 'gotur'], ['Burada kalırsam kurtlar beni yer.', 'gotur'], ['Beni şehre götürür müsün?', 'gotur'], ['Tek başıma kalırsam sabaha çıkmam.', 'gotur'],
  ['Biraz ekmek verir misin?', 'yiyecek'], ['Çok susadım.', 'yiyecek'], ['Günlerdir bir şey yemedim, karnım aç.', 'yiyecek'],
  ['Yarama bakabilir misin?', 'yara'], ['Bacağım kanıyor.', 'yara'],
  ['Geceyi geçirecek bir yer var mı?', 'barinak'], ['Bana borç para verir misin?', 'para'],
  ['Şu paketi kimse görmeden içeri sok, 50 bakır veririm.', 'kirli'], ['Benden bir şey saklıyorsun.', 'sir'], ['Kuzeyde goblin izlerini gördüm.', 'iddia'],
  ['En sevdiğin renk ne?', 'bilgi'], ['Burası neresi?', 'bilgi'], ['Merhaba, benim adım Kaelen.', 'yok'], ['Tamam, anlaştık.', 'kabul'], ['Hayır, istemem.', 'ret'],
  ['Keseni ver yoksa canını yakarım!', 'yok', 'tehdit'], ['Sen korkak bir aptalsın.', 'yok', 'sert'],
  ['Goblin beni öldürecekti.', null], ['Rüzgâr bu gece başka esiyor.', null], ['Yardıma ihtiyacım yok.', 'ret'], ['Seni öldürmem, korkma.', null],
  ['Annem hep böyle derdi.', null],
];
for (const [t, ask, tone] of OKU) {
  const r = readByWords(t, [{ id: 'x', name: 'Lyra Vey', occupation: 'izci' }]);
  bekle(`oku "${t}"`, (r?.ask ?? null) === ask && (!tone || r?.tone === tone), `${r?.ask}/${r?.tone}`);
}

// --- 2. Kuralın kendisi: güven ve huy ters tepmesin
const TEMEL: AnswerFacts = { traits: traitsOf({ id: 'a', words: [] }), trust: 2, grudge: 0, busy: 4, inTown: false, healer: false, worry: 'dert', openQuestion: null, hunger: 5, wound: 3, exposed: 7, threat: 1, allies: 0, money: 0, place: 'Yeşilkoru', limit: null, emptyHanded: false, claimTrue: null };
const oku = (ask: Ask, e: Partial<Reading> = {}): Reading => ({ ask, tone: 'duz', effect: 0, offer: 0, to: 'x', certain: true, ...e });
const kisi = (r: { id: string; traits: string[]; occupation: string; disposition: string }) => traitsOf({ id: r.id, words: r.traits, occupation: r.occupation, leaning: r.disposition });
/** Yardım etme gücü ile reddetme gücü arasındaki fark */
const egilim = (h: Traits, ask: Ask, e: Partial<AnswerFacts>, r: Partial<Reading> = {}) => {
  const s = answerTo(oku(ask, r), { ...TEMEL, traits: h, ...e }, 's')!.verdict!.scores;
  return s.yardim - Math.max(...Object.entries(s).filter(([k]) => k !== 'yardim').map(([, v]) => v));
};
let ters = 0, denenen = 0;
for (const r of RESIDENTS) for (const ask of ['gotur', 'yiyecek', 'yol', 'yara'] as Ask[]) {
  const h = kisi(r);
  for (let t = 0; t < 10; t++) { denenen++; if (egilim(h, ask, { trust: t + 1 }) < egilim(h, ask, { trust: t }) - 0.05) ters++; }
  for (let m = 1; m < 9; m++) { denenen++; if (egilim({ ...h, merhamet: m + 1 }, ask, {}) < egilim({ ...h, merhamet: m }, ask, {}) - 0.05) ters++; }
  for (const o of [10, 50, 200]) { denenen++; if (egilim(h, ask, { money: 300 }, { offer: o * 2 }) < egilim(h, ask, { money: 300 }, { offer: o }) - 0.05) ters++; }
}
bekle('güven, merhamet ya da para artınca yardım azalmaz', ters === 0, `${ters}/${denenen}`);

// --- 3. İnsanlar birbirinden ayrılsın
const DURUM: [string, Reading, Partial<AnswerFacts>][] = [
  ['ormanda yalnız', oku('gotur'), {}], ['aç, parasız', oku('yiyecek'), { hunger: 8, inTown: true, exposed: 0 }], ['aç, paralı', oku('yiyecek'), { hunger: 4, inTown: true, exposed: 0, money: 60 }],
  ['tok, para ister', oku('para'), { hunger: 1, inTown: true, exposed: 0 }], ['yol', oku('yol'), {}], ['soru', oku('bilgi'), { inTown: true }], ['kirli iş 50', oku('kirli', { offer: 50 }), { money: 50, inTown: true }],
  ['sır', oku('sir'), { trust: 5 }], ['tehdit', oku('yok', { tone: 'tehdit', effect: -3 }), {}], ['hakaret', oku('yok', { tone: 'sert', effect: -2 }), { inTown: true }], ['iddia', oku('iddia'), {}],
];
const imza = new Map<string, string[]>();
for (const [ad, r, e] of DURUM) {
  const say: Record<string, number> = {};
  for (const k of RESIDENTS) {
    const a = answerTo(r, { ...TEMEL, ...e, traits: kisi(k) }, k.id)!;
    say[a.id] = (say[a.id] ?? 0) + 1;
    imza.set(k.id, [...(imza.get(k.id) ?? []), a.id]);
  }
  bekle(`"${ad}" herkeste aynı cevap değil`, Object.keys(say).length > 1 || ad === 'yol', JSON.stringify(say));
  console.log(`  ${ad}: ${Object.entries(say).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
const ayri = new Set([...imza.values()].map((x) => x.join())).size;
bekle('51 sakinin en az 25 farklı davranış dizisi var', ayri >= 25, String(ayri));
bekle('huylar sınırda', RESIDENTS.every((r) => TRAITS.every((t) => kisi(r)[t] >= 1 && kisi(r)[t] <= 9)));

// --- 4. Oyunun içinde: tek tutum, gerçek sonuç
function soyle(w: Dunya, t: string, r?: Reading) {
  updateMinds(zihinCtx(w));
  const a = answerPlayer(zihinCtx(w), r ?? readByWords(t, listenersFor(zihinCtx(w), t)), t);
  const satir = describeMinds(zihinCtx(w)).join('\n');
  if (ayrinti) console.log(`\n> ${t}\n  ${a ? `${a.id} ${JSON.stringify(a.verdict?.scores)}` : 'karar yok'}\n  ${satir.match(/BU TUR NİYETİ: .*/g)?.join('\n  ')}`);
  return { a, satir };
}
{
  const w = yeniDunya();
  const c = yolda(w, 'yd_lyra');
  bekle('Lyra huyu eksenlerinden gelir', companionTraits(c).merhamet === 7 && companionTraits(c).durustluk === 9);
  const { a, satir } = soyle(w, 'Beni burada bırakma, yardım et.');
  bekle('Lyra ormanda bırakmaz', a?.id === 'yardim', a?.id);
  bekle('tutum da aynı kararı söyler', getMinds().yd_lyra.stance === 'yardim' && satir.includes('yardım etmeye karar verdi'));
  bekle('tek niyet satırı', (satir.match(/BU TUR NİYETİ:/g) ?? []).length === 1);
  applyImpressions(zihinCtx(w), [{ kisi: 'yd_lyra', etki: 1 }]);
  w.minutes += 3;
  bekle('aynı soruya aynı cevap', soyle(w, 'Beni burada bırakma!').a?.id === 'yardim');
  // Söz verdiği için saatler sonra da yanında
  const pw = { k: w.k, economy: w.economy, character: w.character, minutes: w.minutes + 300, forestCover: 0, terrain: 'forest', activity: 'walk', place: null, distKm: () => 99, hostile: false } as never;
  w.k.x += 1;
  stepParty(pw, 300);
  bekle('söz verince 5 saat sonra hâlâ yanında', Math.abs((getParty().companions.yd_lyra.roadSpot?.x ?? 0) - w.k.x) < 0.01);
  w.k.currentSettlement = 'yesilkoru';
  const out = stepParty({ ...(pw as object), minutes: w.minutes + 310 } as never, 10);
  bekle('Lyra Yeşilkoru kapısına girmez', getParty().companions.yd_lyra.roadSpot === null && out.notes.some((n) => /geride kaldı/.test(n)), out.notes.join());
}
{
  const w = yeniDunya();
  yolda(w, 'yd_lyra');
  const { a } = soyle(w, 'Keseni ver yoksa canını yakarım!');
  bekle('tehdide yardım yok', a?.id === 'sin' || a?.id === 'diren', a?.id);
  const iz = getMinds().yd_lyra.impression;
  applyImpressions(zihinCtx(w), [{ kisi: 'yd_lyra', etki: -3 }]);
  bekle('etki iki kez sayılmaz', getMinds().yd_lyra.impression === iz && iz === -3, `${iz} -> ${getMinds().yd_lyra.impression}`);
  w.minutes += 2;
  soyle(w, 'Bana para ver.');
  bekle('tehditten sonra para yok', w.character.money === 0);
}
{
  const w = yeniDunya();
  sehirde(w, 'altinova', 'market', ['silas', 'ninne']);
  w.character.needs.aclik = 70;
  w.character.money = 40;
  const n = soyle(w, 'Ninne, biraz ekmek verir misin?');
  bekle('Ninne cevap verir', !!n.a);
  const s = soyle(w, 'Silas, biraz ekmek verir misin?');
  bekle('açgözlü Silas karşılıksız vermez', s.a?.id === 'sart' || s.a?.id === 'ret', s.a?.id);
  if (s.a?.id === 'sart') {
    const once = w.character.money, ac = w.character.needs.aclik;
    w.minutes += 1;
    const t = soyle(w, 'Tamam Silas, al parayı.');
    bekle('koşul kabul edilince para gider, ekmek gelir', t.a?.id === 'yardim' && w.character.money === once - s.a.price && w.character.needs.aclik < ac, `${t.a?.id} ${once}->${w.character.money}`);
  }
  bekle('iki kişi varken adsız söz kimseye yazılmaz', (() => { const x = yeniDunya(); sehirde(x, 'altinova', 'market', ['silas', 'ninne']); return soyle(x, 'Bana su verir misin?').a === null; })());
  bekle('anlaşılmayan söze "ne demek istiyorsun"', soyle(w, 'Ninne, şey işte...', oku('belirsiz', { to: 'ninne', certain: false })).a?.id === 'sor');
}

console.log(`\n${gecen} geçti, ${kalan.length} kaldı`);
for (const k of kalan) console.log('  KALDI', k);
process.exit(kalan.length ? 1 : 0);
