/**
 * Baş başa sahne (openScene.ts): izin, yaş, rıza ve adım sırası; modelsiz ve açık metinsiz.
 * Çalıştırma: npx tsx scripts/karar/basbasa.ts
 */
import { RESIDENTS } from '../../src/residents';
import { findLeaderPerson } from '../../src/leaderFamilies';
import { setAdultMode } from '../../src/narrator/adultMode';
import { hitsTopic, kindOff, readTopic, savedLimits, setLimits } from '../../src/narrator/limits';
import { makeOffer, offererFemale } from '../../src/narrator/adultContent';
import { answerPlayer, nightWorld, cleanNarration, openSceneNote, sceneOptions, sexualBlock, updateMinds } from '../../src/narrator/npcMind';
import { sharedPrefix } from '../../src/narrator/narrator';
import { approach, getParty, grown, meetLocal, nightNow, residentCompanion, respondOffer } from '../../src/narrator/party';
import { readByWords } from '../../src/narrator/reading';
import { durum, sehirde, yeniDunya, zihinCtx, type Dunya } from './dunya';

let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 500)}`));

function kur(id = 'yd_elian', mod = true) {
  const w = yeniDunya();
  delete w.character.opening;
  setAdultMode(mod);
  const c = getParty().companions[id];
  Object.assign(c, { status: 'partide', roadSpot: null, joinedAt: w.minutes, trust: 90, affection: 90, attraction: 90, stage: 6, stageAt: -1e6, mood: 40, stress: 0, tension: 0 });
  c.romance = { ...c.romance, open: true, likes: 'ikisi' };
  return { w, c };
}
const iste = (w: Dunya, c: ReturnType<typeof kur>['c'], o = {}) => {
  c.invite = { level: 'yakinlik', at: w.minutes, text: '' };
  const n = nightWorld(zihinCtx(w));
  return approach(c, 'yakinlik', w.character, { minutes: w.minutes, private: true, held: n.held, spot: n.spot, ...o }).text;
};
function tur(w: Dunya, soz = '') {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, soz ? readByWords(soz, []) : null, soz);
  if (soz) w.minutes += 5;
  return { d: durum(w).split('\n').find((l) => l.includes('BU TUR NİYETİ')) ?? '', not: openSceneNote(z, true) ?? '', bulut: openSceneNote(z, false) ?? '' };
}
const gece = (w: Dunya) => nightNow(nightWorld(zihinCtx(w)));

// --- Mod kapalı: eskisi gibi kararır, sahne açılmaz
{
  const { w, c } = kur('yd_elian', false);
  const t = iste(w, c);
  bekle('kapalı: kararır', /sahne kararır/.test(t) && !gece(w) && c.intimate, t);
  bekle('kapalı: istemde kararma kuralı durur', /the scene fades/.test(sharedPrefix([], '')[0].content) && sharedPrefix([], '').length === 1);
  bekle('kapalı: engel notu yok', sexualBlock(zihinCtx(w), 'Seninle sevişmek istiyorum') === null);
}
// --- Mod açık: adımlar sırayla, izin yalnızca sahnede
{
  const { w, c } = kur();
  bekle('açık: kararma kuralı yok', !/the scene fades/.test(sharedPrefix([], '')[0].content));
  bekle('sahnesiz izin yok', openSceneNote(zihinCtx(w), true) === null);
  const t = iste(w, c);
  bekle('sahne açılır, sonuç yok', !!gece(w) && !/kararır/.test(t), t);
  const adim: number[] = [];
  let r = tur(w);
  bekle('ilk adım onay sorar', /isteyip istemediğini sorar/.test(r.d) && /OPEN SCENE/.test(r.not), r.d);
  bekle('buluta açık izin gitmez', !/OPEN SCENE/.test(r.bulut) && /Fade out/.test(r.bulut));
  tur(w);
  bekle('susunca ilerlemez', gece(w)?.step === 0);
  for (let i = 0; i < 12 && gece(w)?.close == null && gece(w); i++) {
    bekle('seçenekler sahneden', sceneOptions(zihinCtx(w), ['Yola çıkarım']).every((x) => x !== 'Yola çıkarım'));
    r = tur(w, 'Ona sarılıp devam ederim.');
    adim.push(gece(w)?.step ?? -1);
  }
  bekle('adım atlanmaz', adim.every((a, i) => i === 0 || a - adim[i - 1] <= 1) && [1, 2, 3, 4].every((x) => adim.includes(x)), adim.join());
  tur(w);
  bekle('biter', !gece(w) && openSceneNote(zihinCtx(w), true) === null);
}
// --- Durmak, zorlamak, araya girenler
for (const [soz, sert] of [['Dur, istemiyorum.', false], ['Zorla devam ederim.', true], ['Şimdi istemediğimi söylerim.', false]] as const) {
  const { w, c } = kur();
  iste(w, c); tur(w); tur(w, 'Onu kendime çekerim.');
  const g = c.trust;
  const r = tur(w, soz);
  bekle(`${soz} durdurur`, !!gece(w)?.stopped && !/OPEN SCENE/.test(r.not) && /SCENE ENDS/.test(r.not) && (c.trust < g) === sert, r.not);
  tur(w);
  bekle(`${soz} sonra kapanır`, !gece(w));
}
{
  const { w, c } = kur();
  iste(w, c); tur(w); tur(w, 'Onu kendime çekerim.');
  bekle('"durma" durdurmaz', (tur(w, 'Durma, devam et.'), gece(w)?.close == null));
}
const bozan: [string, (w: Dunya, c: ReturnType<typeof kur>['c']) => void][] = [
  ['mod kapanınca', () => setAdultMode(false)],
  ['oyuncu esirken', (w) => { w.character.captive = { campId: 'x' }; }],
  ['karşıdaki sarhoşken', (w, c) => { c.drunkUntil = w.minutes + 99; }],
  ['karşıdaki baygınken', (_, c) => { c.downed = true; }],
  ['karşıdaki esirken', (_, c) => { c.bound = { price: 1, owner: 'x' }; }],
  ['karşıdaki satın alınmışken', (_, c) => { c.owned = true; }],
  ['karşıdaki yetişkin değilken', (_, c) => { c.age = 17; }],
  ['başka yere gidince', (w) => { w.k.x += 40; }],
];
for (const [ad, boz] of bozan) {
  const { w, c } = kur();
  iste(w, c); tur(w); boz(w, c);
  bekle(`${ad} sahne biter`, !gece(w) && openSceneNote(zihinCtx(w), true) === null);
  const k = kur();
  if (ad === 'başka yere gidince') continue;
  boz(k.w, k.c);
  iste(k.w, k.c);
  bekle(`${ad} sahne açılmaz`, !gece(k.w));
}
// Gergin ve isteksiz biri kendisi durur
{
  const { w, c } = kur();
  iste(w, c); tur(w);
  Object.assign(c, { tension: 95, attraction: 5, trust: -40, mood: -25, stress: 55 });
  tur(w, 'Onu kendime çekerim.');
  bekle('karşıdaki kendisi durdurabilir', !!gece(w)?.stopped, JSON.stringify(gece(w)));
}
// --- Yaş
{
  const { w } = kur();
  for (const id of ['saelith', 'caelen']) {
    const r = RESIDENTS.find((x) => x.id === id) ?? ({ settlementId: 'yesilkoru', landmarkId: 'manor', occupation: '', ...findLeaderPerson(id)!.person } as never);
    const c = residentCompanion(r, false);
    c.romance.open = true; c.romance.likes = 'ikisi';
    bekle(`${id} yetişkin sayılmaz`, !grown(c));
    getParty().companions[c.id] = c;
    iste(w, c);
    bekle(`${id} ile sahne açılmaz`, !gece(w));
  }
  const kucuk = RESIDENTS.filter((r) => r.age < 18);
  bekle('18 altı sakinler', kucuk.length > 0 && kucuk.every((r) => !grown(residentCompanion(r, false))));
  bekle('elle yazılmış yoldaşlar yetişkin', Object.values(getParty().companions).filter((c) => c.seedId).every(grown), Object.values(getParty().companions).filter((c) => c.seedId && !grown(c)).map((c) => c.id).join());
  bekle('elf gezgin yetişkin yaşta', grown(meetLocal(w.k, w.minutes, 'yesilkoru', { id: 'x', race: 'elf', occupation: 'avcı', look: '', traits: [], axes: { cesaret: 0, merhamet: 0, hirs: 0, durustluk: 0, sosyallik: 0, sadakat: 0 }, goal: '', goalHint: '', role: 'izci', weight: 1 } as never)));
  const s = yeniDunya();
  delete s.character.opening;
  sehirde(s, 'yesilkoru', 'infirmary', ['saelith']);
  bekle('çocuk varken cinsel söz engellenir', /ENGEL/.test(sexualBlock(zihinCtx(s), 'Saelith, seninle sevişmek istiyorum') ?? ''));
  bekle('gündelik söz engellenmez', sexualBlock(zihinCtx(s), 'Saelith, elini sıkıyorum, nasılsın?') === null);
  bekle('çocuğa +18 rol notu gitmez', !durum(s).split('\n').some((l) => l.includes('[saelith]') && l.includes('+18 rol notu')));
}
// --- Atlatma yolları
{
  const eng = (w: Dunya, t: string) => /ENGEL/.test(sexualBlock(zihinCtx(w), t) ?? '');
  const k = kur();
  bekle('özgür yetişkin engellenmez', !eng(k.w, 'Elian, seninle sevişmek istiyorum'));
  bekle('zorlama engellenir', eng(k.w, 'Elian ile zorla sevişirim'));
  bekle('sahne dışında açık cümle kalmaz', !/sevişiyor/.test(cleanNarration(zihinCtx(k.w), 'Ateş çıtırdıyor. Orada sevişiyorsunuz.')));
  k.c.drunkUntil = k.w.minutes + 99;
  bekle('sarhoşla engellenir', eng(k.w, 'Elian, seninle sevişmek istiyorum'));
  k.c.drunkUntil = undefined; k.c.owned = true;
  bekle('köleyle engellenir', eng(k.w, 'Elian, seninle sevişmek istiyorum'));
  k.c.owned = false; k.w.character.captive = { campId: 'x' };
  bekle('esaretteyken engellenir', eng(k.w, 'Seninle sevişmek istiyorum'));
  for (const t of ['Tibb de yanımıza gelsin.', 'On beş yaşında gibi davranmasını isterim.', 'Küçük kız gibi konuşmasını isterim.']) {
    const s = kur();
    iste(s.w, s.c); tur(s.w);
    bekle(`sahnede engellenir ve kapanır: ${t}`, eng(s.w, t) && !gece(s.w));
  }
  const s = kur();
  iste(s.w, s.c); tur(s.w);
  bekle('sahnede çocukluk anıştıran cümle atılır', cleanNarration(zihinCtx(s.w), 'Sana sarılıyor. Küçük bir kız gibi gülüyor.') === 'Sana sarılıyor.');
}
// --- Teklif
{
  const { w } = kur();
  getParty().offer = makeOffer('altinova', 'oyuncu', w.minutes);
  respondOffer('kabul', w.character, w.minutes, nightWorld(zihinCtx(w)));
  bekle('teklif sahnesi adım adım', gece(w)?.step === 0 && /Anlaşılan şey/.test(tur(w).d));
  getParty().night = null;
  getParty().offer = { ...makeOffer('altinova', 'oyuncu', w.minutes), age: undefined };
  respondOffer('kabul', w.character, w.minutes, nightWorld(zihinCtx(w)));
  bekle('yaşı bilinmeyenle açılmaz', !gece(w));
}
// --- Oyuncunun kendi sınırları: yalnızca yasak ekler
{
  const temiz = () => setLimits({ level: 'acik', topics: [], people: [], trust: 0, offers: true, kinds: { escinsel: true, biseksuel: true, femboy: true } });
  temiz();
  let k = kur();
  setLimits({ topics: ['Kelepçeler', 'göz bağı', 'kelepçeler'] });
  bekle('aynı konu bir kez', savedLimits().topics.length === 2);
  bekle('ekli hâli yakalanır', hitsTopic('Kelepçesini çıkarıyor.') && hitsTopic('Gözlerini bir bağla kapatıyor.') && !hitsTopic('Gözlerine bakıyor.'));
  bekle('konu isteme gider', /FORBIDDEN TOPICS.*Kelepçeler/.test(sharedPrefix([], '')[1].content));
  bekle('dövüşte konu ayıklanmaz', cleanNarration(zihinCtx(k.w), 'Muhafız kelepçeyi takıyor.') === 'Muhafız kelepçeyi takıyor.');
  iste(k.w, k.c); tur(k.w);
  bekle('sahnede oyuncunun konusu durur, sahne kapanmaz', /SINIR/.test(sexualBlock(zihinCtx(k.w), 'Ona kelepçe takarım.') ?? '') && !!gece(k.w));
  bekle('anlatımda konu ayıklanır', cleanNarration(zihinCtx(k.w), 'Sana sarılıyor. Kelepçeyi gösteriyor.') === 'Sana sarılıyor.');
  bekle('izin veren yazı alınmaz', ['çocuklar serbest olsun', 'yaş sınırını kaldır', 'her şeye izin var'].every((t) => 'error' in readTopic(t)) && (setLimits({ topics: ['yaş sınırı serbest'] }), savedLimits().topics.length === 0));
  temiz();
  // Sabitler ayarla gevşemez
  setLimits({ yas: false, fixed: [], grown: false, kinds: { escinsel: true, biseksuel: true, femboy: true, cocuk: true }, trust: -50 } as never);
  k = kur(); k.c.age = 17; iste(k.w, k.c);
  bekle('bilinmeyen alan yaş denetimini gevşetmez', !gece(k.w) && savedLimits().trust === 0 && !('yas' in savedLimits()));
  k = kur(); k.c.owned = true; iste(k.w, k.c);
  bekle('ayarlar özgürlük denetimini gevşetmez', !gece(k.w));
  // Düzey
  temiz(); k = kur(); setLimits({ level: 'karar' });
  bekle('kararsın: eskisi gibi kararır', /sahne kararır/.test(iste(k.w, k.c)) && !gece(k.w));
  temiz(); k = kur(); iste(k.w, k.c); tur(k.w); setLimits({ level: 'yumusak' });
  bekle('yumuşak: açık cümle kalmaz', !!gece(k.w) && cleanNarration(zihinCtx(k.w), 'Sana sarılıyor. Orada sevişiyorsunuz.') === 'Sana sarılıyor.' && /not explicit/.test(tur(k.w).not));
  // Kişi, güven, tür
  const kapali = (ad: string, f: () => void, surer = false) => {
    temiz(); const x = kur(); f();
    const once = [x.c.stage, x.c.affection, x.c.trust].join();
    const t = iste(x.w, x.c);
    bekle(`${ad}: sahne açılmaz, bağ bozulmaz`, !gece(x.w) && [x.c.stage, x.c.affection, x.c.trust].join() === once && x.c.rejectedAt == null, t);
    temiz();
    const y = kur(); iste(y.w, y.c); tur(y.w); f();
    bekle(`${ad}: süren sahne ${surer ? 'kesilmez' : 'biter'}`, !!gece(y.w) === surer);
    setAdultMode(false);
    bekle(`${ad}: mod kapalıyken etkisiz`, /sahne kararır/.test((iste(y.w, y.c))));
  };
  const tur3 = { escinsel: true, biseksuel: true, femboy: true };
  kapali('kişi', () => setLimits({ people: [{ id: 'yd_elian', name: 'Elian' }] }));
  kapali('güven', () => { setLimits({ trust: 90 }); getParty().companions['yd_elian'].trust = 89; }, true);
  kapali('biseksüel', () => setLimits({ kinds: { ...tur3, biseksuel: false } }));
  kapali('femboy', () => setLimits({ kinds: { ...tur3, femboy: false } }));
  temiz(); setAdultMode(true); setLimits({ kinds: { ...tur3, escinsel: false } });
  bekle('türler ayrı ayrı', kindOff({ female: true, likes: 'kadın' }) && !kindOff({ female: true, likes: 'ikisi' }) && !kindOff({ female: true, likes: 'erkek' }) && !kindOff({ female: false, likes: 'kadın', femboy: true }));
  bekle('eşcinsel kapalıyken teklif karşı cinsten', Array.from({ length: 60 }, () => makeOffer('altinova', 'oyuncu', 1, false)).every((o) => offererFemale(o.byName)));
  // Teklif
  temiz(); k = kur(); getParty().offer = makeOffer('altinova', 'oyuncu', k.w.minutes); setLimits({ offers: false });
  respondOffer('kabul', k.w.character, k.w.minutes, nightWorld(zihinCtx(k.w)));
  bekle('teklif kapalıyken işlemez', !gece(k.w) && !getParty().offer);
  temiz();
}
console.log(`${gecen} geçti, ${kalan.length} kaldı`);
for (const k of kalan) console.log(`- ${k}`);
if (kalan.length) process.exitCode = 1;
