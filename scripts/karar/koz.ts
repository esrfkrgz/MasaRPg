/**
 * Zor durum ve koz (leverage.ts, plight.ts), modelsiz.
 * Çalıştırma: npx tsx scripts/karar/koz.ts
 */
import { addLeverage, boundByNeed, leveragesOf, playerNeeds, respondToNeed, stepLeverage, tieByNeed, witnessed } from '../../src/leverage';
import { ensureNpcStates, getNpcProfiles } from '../../src/npcLife';
import { addRel, getRel } from '../../src/npcSocial';
import { RESIDENTS } from '../../src/residents';
import { traitsOf } from '../../src/narrator/decision';
import { dealNow } from '../../src/narrator/dealings';
import { answerPlayer, nightWorld, sceneOptions, sexualBlock, updateMinds } from '../../src/narrator/npcMind';
import { getParty, nightNow } from '../../src/narrator/party';
import { describeLeverage, leverageIntent, resolveLeverage, stepPlayerLeverage } from '../../src/narrator/plight';
import { readByWords } from '../../src/narrator/reading';
import { setAdultMode } from '../../src/narrator/adultMode';
import { peopleHere } from '../../src/narrator/town';
import { resolveWork } from '../../src/narrator/trade';
import { parseAction } from '../../src/narrator/actions';
import { durum, sehirde, yeniDunya, zihinCtx, type Dunya } from './dunya';

let gecen = 0;
const kalan: string[] = [];
const altin = RESIDENTS.find((r) => r.settlementId === 'altinova' && /hancısı/.test(r.occupation))!.id;
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 600)}`));
const DAY = 1440;
const HAN: [string, string][] = [['basakbuku', 'hamlin'], ['altinova', altin], ['sogutcay', 'rafe']];

function hanDa(sid: string, id: string, o: { para?: number; guven?: number } = {}) {
  const w = yeniDunya();
  delete w.character.opening;
  ensureNpcStates(w.economy, Math.random);
  sehirde(w, sid, 'tavern', [id]);
  w.character.money = o.para ?? 0;
  Object.assign(w.character.needs, { aclik: 20, susuzluk: 20 });
  if (o.guven != null) w.economy.npcs[id].trust = o.guven;
  return w;
}
function tur(w: Dunya, soz = '', id = '') {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, soz ? readByWords(soz, [{ id, name: 'Kişi', occupation: '' }]) : null, soz);
  return durum(w).split('\n').find((l) => l.startsWith('- ') && l.includes(`[${id}]`) && l.includes('BU TUR NİYETİ')) ?? '';
}
const surer = (w: Dunya) => dealNow(w.character, w.k, w.minutes);

// --- 1. Huya göre seçim
{
  const say = (words: string[], leaning?: string) => {
    const n: Record<string, number> = { karsiliksiz: 0, adil: 0, cikar: 0, uzak: 0 };
    for (let i = 0; i < 400; i++) n[respondToNeed(traitsOf({ id: `x${i}`, words, leaning }), { need: 7, gain: 6, bond: 1, grudge: 0 }, `${i}`).id]++;
    return n;
  };
  const iyi = say(['şefkatli', 'cömert'], 'iyi'), kotu = say(['açgözlü', 'kurnaz'], 'kötü'), duz = say(['adil', 'çalışkan']);
  console.log({ iyi, kotu, duz });
  bekle('iyi kalpli yardım eder', iyi.karsiliksiz > 250 && iyi.cikar < 20, JSON.stringify(iyi));
  bekle('çıkarcı yararlanır', kotu.cikar > 300, JSON.stringify(kotu));
  bekle('adil kişi adil davranır', duz.adil > duz.cikar && duz.adil > 100, JSON.stringify(duz));
}
// --- 2. Han: fark eder, şartını söyler, sonuç motorda gerçekleşir
for (const [sid, id] of HAN) for (const guven of [-20, 0, 60]) {
  const ad = `${id}/${guven}`;
  const w = hanDa(sid, id, { guven });
  bekle(`${ad} hancı burada`, peopleHere(w.economy, sid as never, 'tavern').some((p) => p.id === id));
  let n = tur(w, '', id);
  const d = surer(w);
  if (!d) { bekle(`${ad} uzak durdu`, guven <= 0); continue; }
  bekle(`${ad} önce fark eder`, d.kind === 'zor' && d.step === 0 && !n.includes(d.terms!) && /HENÜZ YOK/.test(n), n);
  n = tur(w, 'Dürüstçe zor durumda olduğumu söylerim.', id);
  bekle(`${ad} sonra şartını söyler`, n.includes(d.terms!) && !w.character.lodging, n);
  bekle(`${ad} seçenekler o adımın`, sceneOptions(zihinCtx(w), ['x']).some((x) => /vazgeçtim/i.test(x)), sceneOptions(zihinCtx(w), []).join());
  const soz = d.way === 'karsiliksiz' ? 'Teşekkür edip kabul ederim.' : 'Karşılığını çalışarak öderim.';
  n = tur(w, soz, id);
  bekle(`${ad} oda verilir`, w.character.lodging?.sid === sid, n);
  bekle(`${ad} koz kalır`, leveragesOf(w.economy).length === (d.way === 'karsiliksiz' ? 0 : 1) && boundByNeed(w.economy, id, w.minutes), JSON.stringify(leveragesOf(w.economy)));
  if (d.way !== 'karsiliksiz') {
    bekle(`${ad} iş sözü özette`, describeLeverage(w.economy, w.k, w.minutes).join().includes('saat ücretsiz iş'));
    const r = resolveWork(w.k, w.character, d.hours! * 60, w.economy);
    bekle(`${ad} çalışınca söz kapanır, para gelmez`, !leveragesOf(w.economy).length && w.character.money === 0, r.text);
  }
  tur(w, '', id);
  bekle(`${ad} aynı gün yinelenmez`, !surer(w));
  // Reddetmek serbest ve bedelsiz
  const w2 = hanDa(sid, id, { guven });
  const once = w2.economy.npcs[id].trust;
  tur(w2, '', id); tur(w2, 'Dürüstçe zor durumda olduğumu söylerim.', id); tur(w2, 'Vazgeçtim, istemiyorum.', id);
  bekle(`${ad} ret bedelsiz`, !leveragesOf(w2.economy).length && !w2.character.lodging && w2.economy.npcs[id].trust === once, `${once} → ${w2.economy.npcs[id].trust}`);
}
{
  const [sid, id] = HAN[0];
  const zengin = hanDa(sid, id, { para: 200 });
  tur(zengin, '', id);
  bekle('parası olana karışmaz', !surer(zengin));
  const w = hanDa(sid, id, { guven: 0 });
  tur(w, 'Kalacak bir yer var mı?', id);
  bekle('isteyene doğrudan şart söylenir', !surer(w) || surer(w)!.step === 1, JSON.stringify(surer(w)));
}
// Aç, yaralı ve aranan
{
  const w = hanDa('altinova', altin, { guven: 60 });
  w.character.needs.aclik = 85;
  // Durumu çok ağır olana iyi yürekli biri sormadan yardım eder (updateMinds); burada yalnızca konuşma denenir
  answerPlayer(zihinCtx(w), null, '');
  bekle('hancı aç olana önce yemek verir', surer(w)?.need_ === 'ac', JSON.stringify(surer(w)));
  tur(w, 'Dürüstçe zor durumda olduğumu söylerim.', altin);
  tur(w, surer(w)?.way === 'karsiliksiz' ? 'Teşekkür edip kabul ederim.' : 'Borcu kabul ediyorum.', altin);
  bekle('yemek yenir', w.character.needs.aclik <= 30 && !w.character.lodging, w.character.needs.aclik);
  // Yardımseverliğiyle bilinmeyen hancılar aç oyuncuyu gerçekten şarta bağlar
  const yollar: string[] = [];
  for (const [sid, id] of HAN) for (const guven of [-30, 0]) {
    const x = hanDa(sid, id, { guven });
    x.character.needs.aclik = 80;
    tur(x, '', id);
    yollar.push(`${id}/${guven}: ${surer(x)?.need_ ?? 'konuşma yok'} ${surer(x)?.way ?? ''} açlık ${Math.round(x.character.needs.aclik)}`);
  }
  console.log(yollar);
  let sus = 0, yanlis = 0;
  for (const r of RESIDENTS) {
    const x = hanDa(r.settlementId, r.id, { para: 200 });
    sehirde(x, r.settlementId, r.landmarkId, [r.id]);
    (x.character.prog ??= {}).bounties = [{ sid: r.settlementId, amount: 200, reason: 'x', since: 0 }];
    tur(x, '', r.id);
    const d = surer(x);
    if (!d) continue;
    d.need_ === 'aranan' && d.way === 'cikar' ? sus++ : yanlis++;
    if (/muhafız|çavuş/i.test(RESIDENTS.find((q) => q.id === d.who)!.occupation)) yanlis++;
  }
  console.log({ susPayiIsteyen: sus, sakin: RESIDENTS.length });
  bekle('sus payını yalnızca bazıları ister', sus > 0 && sus < RESIDENTS.length / 2 && !yanlis, `${sus} ${yanlis}`);
  const h = RESIDENTS.find((r) => /şifa|hekim|otacı/i.test(r.occupation) && !['camliyuva', 'yesilkoru'].includes(r.settlementId));
  if (h) {
    const y = hanDa(h.settlementId, h.id, { guven: 60 });
    sehirde(y, h.settlementId, h.landmarkId, [h.id]);
    y.character.hp = 2;
    answerPlayer(zihinCtx(y), null, '');
    bekle('şifacı yarayı görür', surer(y)?.need_ === 'yarali', JSON.stringify(surer(y)));
  }
}
// --- 3. Borç: ödeme, vade
{
  const [sid, id] = HAN[1];
  const w = hanDa(sid, id, { para: 60 });
  const ctx = () => zihinCtx(w);
  addLeverage(w.economy, { holder: id, on: 'oyuncu', kind: 'borc', amount: 50, sid: sid as never, at: w.minutes, due: w.minutes + DAY, harsh: true });
  bekle('borçlu sayılır', playerNeeds(w.character, w.economy).some((n) => n.id === 'borclu'));
  w.minutes += 2 * DAY;
  const not = stepPlayerLeverage(ctx());
  bekle('vadesi geçen ağır borç büyür', leveragesOf(w.economy)[0].amount === 63 && not.length === 1, JSON.stringify([not, leveragesOf(w.economy)]));
  bekle('günde bir kez', stepPlayerLeverage(ctx()).length === 0);
  resolveLeverage(ctx(), { islem: 'ode', kisi: id });
  bekle('kısmi ödeme', w.character.money === 0 && leveragesOf(w.economy)[0].amount === 3);
  w.character.money = 10;
  resolveLeverage(ctx(), { islem: 'ode' });
  bekle('borç kapanır', !leveragesOf(w.economy).length && w.character.money === 7);
}
// --- 4. Oyuncu başkasının darlığını kullanır
{
  const [sid, id] = HAN[2];
  let boyun = 0, direndi = 0, aldi = 0;
  for (let i = 0; i < 40; i++) {
    const w = hanDa(sid, id, { para: 100, guven: 10 });
    w.minutes += i * DAY;
    const n = w.economy.npcs[id];
    bekle('kozsuz sıkıştırılamaz', /koz yok/.test(resolveLeverage(zihinCtx(w), { islem: 'sikistir', kisi: id }).text) && n.trust === 10);
    n.wealth = 8;
    const r = resolveLeverage(zihinCtx(w), { islem: 'borcver', kisi: id, adet: 30, agir: true });
    if (!leveragesOf(w.economy).length) { bekle('almayınca para gitmez', w.character.money === 100, r.text); continue; }
    aldi++;
    bekle('ağır borç', w.character.money === 70 && leveragesOf(w.economy)[0].amount === 54, r.text);
    const t = n.trust;
    const s = resolveLeverage(zihinCtx(w), { islem: 'sikistir', kisi: id, secim: i % 2 ? 'bilgi' : 'para' });
    /boyun eğmedi/.test(s.text) ? direndi++ : boyun++;
    bekle('sıkıştırmanın bedeli var', n.trust <= t - 15 && w.economy.grudges.length === 1 && boundByNeed(w.economy, id, w.minutes + 20 * DAY), s.text);
    resolveLeverage(zihinCtx(w), { islem: 'bagisla', kisi: id });
    bekle('bağışlamak kini siler', !leveragesOf(w.economy).length && !w.economy.grudges.length);
  }
  console.log({ aldi, boyun, direndi });
  const w = hanDa(sid, id);
  w.economy.grudges = [{ id, sid, at: w.minutes }];
  for (let i = 0; i < 95; i++) { w.minutes += DAY; stepPlayerLeverage(zihinCtx(w)); }
  bekle('kin sonsuza dek sürmez', !w.economy.grudges.length);
  const k = [{ id, name: 'Rafe Thorne' }];
  bekle('sözden borç', JSON.stringify(leverageIntent("Rafe'e 30 bakır borç veriyorum.", k)) === JSON.stringify({ tur: 'koz', islem: 'borcver', kisi: id, adet: 30, agir: false }), JSON.stringify(leverageIntent("Rafe'e 30 bakır borç veriyorum.", k)));
  bekle('sözden ödeme', leverageIntent('Borcumu ödüyorum.', k)?.tur === 'koz' && leverageIntent('Bana borç verir misin?', k) === null);
  bekle('model eylemi', parseAction({ tur: 'koz', islem: 'sikistir', kisi: id, secim: 'bilgi' })?.tur === 'koz' && parseAction({ tur: 'koz', islem: 'baska' }) === null);
}
// --- 5. Sakinler birbirinin darlığından yararlanır
{
  const w = yeniDunya();
  ensureNpcStates(w.economy, Math.random);
  const olay: string[] = [];
  const ctx = { rand: Math.random, push: (_: unknown, t: string) => void olay.push(t), remember: (n: { memory: unknown[] }, at: number, text: string) => void n.memory.unshift({ at, text }), profiles: getNpcProfiles() };
  const ilk = Object.values(w.economy.npcs as Record<string, { wealth: number }>).filter((n) => n.wealth < 30).length;
  let enCok = 0, sert = 0, adil = 0, sir = 0;
  for (let g = 0; g < 720; g++) {
    stepLeverage(w.economy, w.minutes + g * DAY, ctx as never, (a, b, d) => { if (d) addRel(w.economy, a, b, d); return getRel(w.economy, a, b); });
    const l = leveragesOf(w.economy);
    enCok = Math.max(enCok, l.length);
    for (const x of l) if (x.at === w.minutes + g * DAY) x.kind === 'sir' ? sir++ : x.harsh ? sert++ : adil++;
  }
  console.log({ darda: ilk, sert, adil, sir, enCok, olay: olay.length, ornek: olay.slice(0, 3) });
  bekle('iki yılda hem adil hem ağır borç olur', sert > 0 && adil > 0, JSON.stringify({ sert, adil }));
  bekle('sayı taşmaz', enCok <= 45 && olay.length < 200, `${enCok} ${olay.length}`);
  const [a, b] = getNpcProfiles().filter((p) => p.settlementId === 'altinova');
  w.economy.leverages = [{ id: 1, holder: a.id, on: b.id, kind: 'borc', amount: 11, sid: 'altinova', at: 0, due: 1e9, harsh: true }];
  const kisi = [a, b].map((p) => ({ id: p.id, name: p.name }));
  w.economy.npcs[b.id].trust = 0;
  bekle('görmeden bilinmez', witnessed(w.economy, [kisi[1]], new Set()).length === 0 && !leveragesOf(w.economy)[0].known);
  bekle('ikisi yan yanayken görülür, adı bilinmeyenin adı geçmez', witnessed(w.economy, kisi, new Set()).length === 1 && !witnessed(w.economy, kisi, new Set()).join().includes(a.name));
}
// --- 6. Sabit sınır: koz varken yakınlaşma yok
{
  const w = yeniDunya();
  delete w.character.opening;
  setAdultMode(true);
  const c = getParty().companions.yd_elian;
  Object.assign(c, { status: 'partide', roadSpot: null, trust: 90, mood: 40, stress: 0 });
  const z = () => zihinCtx(w);
  const ac = () => { getParty().night = { ids: [c.id], step: 0, cue: 'yeni', turns: 0, at: w.minutes, spot: nightWorld(z()).spot } as never; };
  ac();
  bekle('koz yokken engel yok', !!nightNow(nightWorld(z())));
  addLeverage(w.economy, { holder: 'oyuncu', on: c.id, kind: 'borc', amount: 10, sid: 'altinova', at: 0, due: 1e9, harsh: false });
  bekle('borçluyken kapanır', nightNow(nightWorld(z())) === null);
  w.economy.leverages = [{ id: 1, holder: c.id, on: 'oyuncu', kind: 'borc', amount: 10, sid: 'altinova', at: 0, due: 1e9, harsh: false }];
  ac();
  bekle('oyuncu borçluyken de kapanır', nightNow(nightWorld(z())) === null);
  w.economy.leverages = [];
  tieByNeed(w.economy, c.id, w.minutes + DAY);
  ac();
  bekle('yeni darlık yardımında kapanır', nightNow(nightWorld(z())) === null);
  w.economy.needTies = {};
  bekle('borca karşılık istenemez', !!sexualBlock(z(), "Elian'a borcuna karşılık benimle sevişmesini söylerim."));
  setAdultMode(false);
}
console.log(`${gecen} geçti, ${kalan.length} kaldı`);
for (const x of [...new Set(kalan)].slice(0, 25)) console.log('-', x);
