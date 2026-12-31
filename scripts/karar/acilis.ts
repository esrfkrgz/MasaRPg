/**
 * Açılış görevi (ormandaki yalnız elf): modelsiz kontroller, gerçek oyun modülleriyle.
 * Çalıştırma: npx tsx scripts/karar/acilis.ts [kayıt dosyası]
 */
import { advanceWalk, clearEncounter, getEncounter, resolveCombatAction, startWalk, type NarratorAction } from '../../src/narrator/actions';
import { buildWorldHexEnvironment } from '../../src/hexEnvironment';
import { KM_PER_PX } from '../../src/mapGrid';
import { resolveLesson } from '../../src/narrator/learning';
import { applyOpening, openingIntent, openingMove, openingOptions, openingPlaces, partWays, type OpeningMove } from '../../src/narrator/openingQuest';
import { candidatesHere, getParty, invite, stepParty } from '../../src/narrator/party';
import { stepProgress } from '../../src/narrator/progressStep';
import { restsWell } from '../../src/narrator/property';
import { resolveDestination } from '../../src/narrator/travel';
import { answerPlayer, updateMinds } from '../../src/narrator/npcMind';
import { readByWords } from '../../src/narrator/reading';
import { durum, kayittan, yeniDunya, zihinCtx, zones, type Dunya } from './dunya';

const env = buildWorldHexEnvironment(null, zones);
let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${ne}`));
const ctx = (w: Dunya) => ({ k: w.k, economy: w.economy, env, zones, character: w.character, minutes: w.minutes }) as never;
const lyra = () => getParty().companions.yd_lyra;
const uzak = (w: Dunya, p: { x: number; y: number }) => Math.hypot(p.x - w.k.x, p.y - w.k.y) * KM_PER_PX;

function yuru(w: Dunya, dx: number, dy: number, dk: number): string | null {
  const c = ctx(w) as Parameters<typeof advanceWalk>[0];
  const out = advanceWalk(c, startWalk(c, { dx, dy, label: 'x' }, null), dk);
  w.minutes = c.minutes;
  return out.stop;
}
/** Batıya yürü; araya başka bir olay girerse sürdür */
function bati(w: Dunya) {
  for (let i = 0; i < 12 && w.character.opening.stage === 'bekliyor'; i++) yuru(w, -1, 0, 30);
}
function yap(w: Dunya, m: OpeningMove) {
  const r = applyOpening(ctx(w), m);
  w.minutes += r.minutes;
  return r.text;
}
function izSur(w: Dunya) {
  let n = 0;
  while ((w.character.opening.stage === 'alan' || w.character.opening.stage === 'kacti') && n++ < 40) yap(w, 'iz');
  return n;
}
function dovus(w: Dunya, tur: 'saldir' | 'kac' = 'saldir') {
  let n = 0;
  while (getEncounter() && n++ < 60) w.minutes += resolveCombatAction(ctx(w), tur)?.minutes ?? 0;
  return n;
}
/** Bir anlatım turu: söz varsa Lyra'ya söylenir; KARARLAR satırını döndürür */
function tur(w: Dunya, soz = '') {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, soz ? readByWords(soz, [{ id: 'yd_lyra', name: 'Lyra Vey', occupation: '' }]) : null, soz);
  w.minutes += soz ? 1 : 0;
  return durum(w).split('\n').find((l: string) => /^- .*BU TUR NİYETİ:/.test(l)) ?? '';
}
function saat(w: Dunya, n: number) {
  const out: string[] = [];
  let enc = null;
  for (let i = 0; i < n && !enc; i++) {
    w.minutes += 60;
    const r = stepProgress({ k: w.k, economy: w.economy, character: w.character, minutes: w.minutes, busy: false }, 1);
    stepParty({ k: w.k, economy: w.economy, character: w.character, minutes: w.minutes, forestCover: 90, terrain: 'forest', activity: 'idle', place: null, distKm: () => 12, hostile: false } as never, 60);
    out.push(...r.notes);
    if (r.encounter && /öç almaya/.test(r.encounter.label)) enc = r.encounter;
  }
  return { out, enc };
}
const niyet = (w: Dunya, t: string): NarratorAction | null => openingIntent(t, w.character, w.k);
const secenek = (w: Dunya, t: string) => { const a = niyet(w, t); return a?.tur === 'acilis' ? a.secim : a?.tur ?? null; };

// --- Bulma
{
  const w = yeniDunya();
  bekle('batı önerilir', openingOptions(['Güneye yürüyorum.'], w.character, w.k).some((x) => /Batıya/.test(x)));
  yuru(w, 1, 0, 60);
  bekle('doğuda görev çıkmaz', w.character.opening.stage === 'bekliyor');
  w.minutes += 40 * 1440;
  yuru(w, -1, 0, 60); clearEncounter();
  bati(w);
  bekle('kırk gün sonra da batıda bekliyor', w.character.opening.stage === 'alan', w.character.opening.stage);
  const d = durum(w);
  bekle('izler bulununca elf açık edilmez', !/elf kadın|Lyra/.test(d.split('\n').filter((l: string) => l.startsWith('SAHNE (motor)')).join()));
  bekle('üç seçenek', openingOptions([], w.character, w.k).length === 3);
  bekle('izi takip', secenek(w, 'Yerdeki izleri takip ederim.') === 'iz');
  bekle('silah', secenek(w, 'Ölü goblinlerden birinin silahını alırım.') === 'silah');
  yap(w, 'silah');
  bekle('silah alındı', w.character.inventory.includes('paslı bir goblin hançeri'));
  bekle('ikinci silah yok', /zaten/.test(yap(w, 'silah')) && w.character.inventory.length === 1);
}
{
  const w = yeniDunya();
  const t0 = w.minutes;
  bati(w);
  bekle('yarım saat batı yeter', w.minutes - t0 <= 35, w.minutes - t0);
  izSur(w);
  bekle('izler elfe çıkar', w.character.opening.stage === 'gozcu');
  bekle('adı bilinmez', !durum(w).includes('Lyra'));
  for (const o of openingOptions([], w.character, w.k)) bekle(`seçenek tanınır: ${o}`, !!secenek(w, o));
  bekle('yardım etmeden gitmek yardım sayılmaz', secenek(w, 'Yardım etmeden uzaklaşırım.') === 'kac' && secenek(w, 'Ona yardım etmem.') === 'kac');
  bekle('atılış tek adım', (() => { const can = w.character.hp; yap(w, 'yardim'); return getEncounter()?.fighting === true && getEncounter()!.foes.filter((f) => f.state === 'ayakta').length === 3 && w.character.hp === can; })(), JSON.stringify([w.character.hp, w.character.maxHp, getEncounter()?.fighting, getEncounter()?.foes.map((f) => f.state)]));
  clearEncounter(); w.character.opening.stage = 'gozcu';
  bekle('silahı alıp yardım', secenek(w, 'Silahını alıp elfe yardım ederim') === 'silah_yardim');
  bekle('modelin saldırı eylemi yardımdır', openingMove(w.character, w.k, { tur: 'saldir' }) === 'yardim');
}

// --- Yardım
const say = { kurtardi: 0, dustu: 0 };
for (const silah of [true, false]) {
  const s = { zafer: 0, tur: 0, can: 0, n: 400 };
  for (let i = 0; i < s.n; i++) {
    const w = yeniDunya();
    bati(w); izSur(w);
    const t = yap(w, silah ? 'silah_yardim' : 'yardim');
    if (i === 0) bekle('elf birini öldürür', /goblin 4 hedefini bıçağıyla devirdi/.test(t), t);
    s.tur += 1 + dovus(w);
    const o = w.character.opening;
    if (o.bond === 'kurtardi') { s.zafer++; s.can += w.character.hp; }
    say[o.bond as 'kurtardi' | 'dustu']++;
    if (o.bond === 'dustu' && (o.stage !== 'siginak' || w.character.captive || uzak(w, o.shelter) > 0.1)) kalan.push('yenilince sığınakta uyanmadı');
    if (lyra().status !== 'aday' || !lyra().roadSpot || !candidatesHere(w.k, null).some((c) => c.id === 'yd_lyra')) kalan.push('dövüşten sonra elf yanında değil');
  }
  console.log(`${silah ? 'hançerle' : 'silahsız'}: ${Math.round((s.zafer / s.n) * 100)}% zafer, ortalama ${(s.tur / s.n).toFixed(1)} tur, zaferde kalan can ${(s.can / Math.max(1, s.zafer)).toFixed(1)}/11`);
}
{
  const w = yeniDunya();
  bati(w); izSur(w);
  w.character.abilities.guc = 30; w.character.hp = w.character.maxHp = 200;
  yap(w, 'silah_yardim'); dovus(w);
  const o = w.character.opening;
  bekle('kurtarınca yanında', o.stage === 'sonra' && !w.k.met.has('yd_lyra'));
  const yasak = (l: string) => l.split('HENÜZ YOK')[0];
  let n = tur(w);
  bekle('önce soru sorar', /neden karıştın/.test(n) && !/Lyra|yakında saklanacak|yol tarif/.test(yasak(n)), n);
  bekle('daha çağrılmadan sığınağa gidilmez', secenek(w, 'Onunla birlikte giderim.') === null && /çağırmadı/.test(yap(w, 'siginak')) && o.stage === 'sonra');
  bekle('modelin önerisi karışmaz', !openingOptions(['Sığınağa gidiyorum'], w.character, w.k).includes('Sığınağa gidiyorum'));
  n = tur(w, 'Kim olduğunu sorarım.');
  bekle('sonra kısa teşekkür', o.step === 1 && /Teşekkürü tek/.test(n), n);
  const g = lyra().trust;
  n = tur(w, 'Sen aptal mısın, defol!');
  bekle('kaba söz ilerletmez', o.step === 1 && /ağrına/.test(n) && lyra().trust < g, n);
  n = tur(w);
  bekle('söz yoksa yinelemez', o.step === 1 && /zorunda değil/.test(n), n);
  n = tur(w, 'Goblinlerin onu neden sıkıştırdığını sorarım.');
  bekle('sonra gidecek yer', o.step === 2 && /gidecek bir yeri/.test(n), n);
  n = tur(w, 'Gidecek bir yerim olmadığını söylerim.');
  bekle('davet en son', o.step === 3 && /saklanacak bir yeri/.test(n), n);
  bekle('davetten sonra gidilir', openingOptions([], w.character, w.k).some((x) => secenek(w, x) === 'siginak'));
  yap(w, 'siginak');
  bekle('yarı yolda durulur', o.stage === 'sonra' && o.step === 4 && uzak(w, o.shelter) > 0.3);
  bekle('yolda hâlâ yanında', /ne işi var/.test(tur(w)));
  tur(w, 'Nereden geldiğimi bilmediğimi söylerim.');
  bekle('devam', secenek(w, 'Yola devam ederiz.') === 'siginak' && secenek(w, 'Kendi yoluma devam ederim, ayrılıyorum') !== null);
  const su = w.character.needs.susuzluk = 80; w.character.needs.aclik = 60;
  const v = yap(w, 'siginak');
  bekle('sığınakta, adı ve ikramı yok', o.stage === 'siginak' && uzak(w, o.shelter) < 0.1 && !w.k.met.has('yd_lyra') && w.character.needs.susuzluk === su && !/Lyra|kuru et|öğret/.test(v), v);
  bekle('varınca yalnız yer gösterir', /Oturacak yeri/.test(tur(w)));
  bekle('ders henüz yok', !openingOptions([], w.character, w.k).some((x) => /öğren/.test(x)));
  n = tur(w, 'Gösterdiği yere otururum.');
  bekle('su, adını sorar', w.character.needs.susuzluk < su && w.character.needs.aclik === 60 && /adını sorar/.test(n), n);
  n = tur(w, 'Ona adımı söylerim.');
  bekle('sonra adı', w.k.met.has('yd_lyra') && /yalnızca "Lyra"/.test(n), n);
  tur(w, 'Ateşe bakıp susarım.');
  bekle('sonra yemek', o.step === 13 && w.character.needs.aclik < 60);
  n = tur(w, 'Bu ormanda nasıl hayatta kalacağımı bilmediğimi söylerim.');
  bekle('ders teklifi en son', o.step === 14 && /iz okumayı/.test(n), n);
  bekle('sığınakta iyi uyunur', restsWell(w.character, w.k, w.minutes));
  const ist = () => invite({ companion: lyra() }, w.character, w.k, w.minutes);
  bekle('hemen katılmaz', !/EVET/.test(ist().text));
  const ders = openingOptions(['Çevreme bakarım.'], w.character, w.k);
  bekle('ders önerilir', ders[0] === "Lyra'dan iz sürme öğrenirim.", ders.join('|'));
  const a = niyet(w, ders[0]);
  bekle('ders niyeti', a?.tur === 'ogren' && a.beceri === 'iz', JSON.stringify(a));
  const dersAl = (b: string) => {
    let son = resolveLesson(w.k, w.economy, w.character, 'yd_lyra', b, false, w.minutes);
    let dk = son.minutes;
    for (let i = 0; i < 4 && w.character.deal && w.character.deal.close == null; i++) { son = resolveLesson(w.k, w.economy, w.character, 'yd_lyra', b, false, w.minutes); dk += son.minutes; w.minutes += son.minutes; }
    w.character.deal = undefined;
    return { text: son.text, minutes: dk };
  };
  const ilk = resolveLesson(w.k, w.economy, w.character, 'yd_lyra', 'iz', false, w.minutes);
  bekle('ders hemen bitmez', ilk.minutes < 10 && /henüz bir şey öğrenmedin/.test(ilk.text), ilk.text);
  bekle('ders başlayınca tanışma konuşması biter', /düzeyini yoklar/.test(tur(w)) && o.step === undefined, tur(w));
  const r = dersAl('iz');
  tur(w, 'Teşekkür ederim.');
  bekle('konuşma biter, kendi kararı başlar', o.step === undefined && !!tur(w) && !/yolu tarif/.test(tur(w)), tur(w));
  bekle('ders verir', /dersi bitti/.test(r.text) && r.minutes >= 120 && r.minutes < 130, r.text + r.minutes);
  bekle('anlatıcı dersi bilir', /ÖĞRETEBİLECEKLER.*yd_lyra/.test(durum(w)));
  for (let i = 0; i < 14; i++) dersAl('otlar');
  bekle('dersler güveni artırır', lyra().trust >= 40, lyra().trust);
  bekle('davet önerilir', openingOptions([], w.character, w.k).includes('Lyra, benimle gelir misin?'));
  let evet = false;
  for (let i = 0; i < 20 && !evet; i++) { evet = /EVET/.test(ist().text); w.minutes += 13 * 60; lyra().trust += 2; }
  bekle('sonunda katılır', evet && lyra().status === 'partide');
  bekle('partideyken sığınakta ikinci kez görünmez', !candidatesHere(w.k, null).some((c) => c.id === 'yd_lyra'));
  // Ayrılırsa evine döner
  lyra().status = 'ayrildi'; lyra().leftAt = w.minutes; lyra().roadSpot = null;
  w.k.x += 100;
  saat(w, 2);
  bekle('partiden ayrılınca sığınağına döner', !!lyra().roadSpot && Math.hypot(lyra().roadSpot!.x - o.shelter.x, lyra().roadSpot!.y - o.shelter.y) < 1);
}
// --- Bırakıp gitmek, kaçan goblinler, kalıcılık
{
  const w = yeniDunya();
  bati(w); izSur(w);
  w.character.abilities.guc = 30; w.character.hp = w.character.maxHp = 200;
  yap(w, 'yardim'); dovus(w);
  partWays(w.character, w.k, w.minutes);
  const o = w.character.opening;
  w.k.x += 60;
  const s = saat(w, 24 * 8);
  bekle('kaçan goblinler günler sonra gelir', s.enc?.foes.length === 3);
  saat(w, 24 * 60);
  bekle('iki ay sonra hâlâ sığınakta', !!lyra().roadSpot && lyra().roadSpot!.x === o.shelter.x);
  const d = resolveDestination('sığınağa', w.k, w.economy, openingPlaces(w.character, w.k));
  bekle('sığınağa yolculuk', !!d && d.x === o.shelter.x, d);
  bekle('sığınağa dön', secenek(w, 'Sığınağa geri dönüyorum.') === 'yolculuk');
}
// --- Kaçmak
const kacis = { gordu: 0, habersiz: 0 };
for (let i = 0; i < 60; i++) {
  const w = yeniDunya();
  bati(w); izSur(w);
  yap(w, 'kac');
  const o = w.character.opening;
  kacis[o.bond as 'gordu' | 'habersiz']++;
  if (o.stage !== 'kacti' || lyra().status !== 'aday') kalan.push('kaçınca elf kayboldu');
  if (i > 3) continue;
  w.k.x += 80; w.minutes += 30 * 1440; saat(w, 1);
  const d = resolveDestination('savaş alanı', w.k, w.economy, openingPlaces(w.character, w.k))!;
  w.k.x = d.x; w.k.y = d.y;
  izSur(w);
  bekle('bir ay sonra izlerden sığınak bulunur', o.stage === 'siginak' && candidatesHere(w.k, null).some((c) => c.id === 'yd_lyra'), o.stage);
  bekle('sığınakta önce durdurur', /durdurur/.test(tur(w)) && (tur(w, 'Ellerimi gösterip zarar vermeyeceğimi söylerim.'), tur(w, 'Yardıma ihtiyacım olduğunu söylerim.'), o.step === 22));
  bekle('gördüyse soğuk başlar', o.bond === 'gordu' ? lyra().trust < 0 : lyra().trust <= 4, lyra().trust);
}
{
  let yarim = 0;
  for (let i = 0; i < 40; i++) {
    const w = yeniDunya();
    bati(w); izSur(w);
    w.character.hp = w.character.maxHp = 300;
    yap(w, 'yardim');
    if (!getEncounter()) continue;
    dovus(w, 'kac');
    if (w.character.opening.bond === 'yarim' && w.character.opening.stage === 'kacti' && lyra().status === 'aday') yarim++;
    else kalan.push('dövüşten kaçış yanlış işlendi');
  }
  bekle('dövüşün ortasında kaçış', yarim > 0);
}
{
  const w = yeniDunya();
  bati(w); izSur(w);
  saat(w, 2);
  bekle('beklerse elf kendi kurtulur', w.character.opening.stage === 'kacti' && lyra().status === 'aday');
}
// --- İzi kaybedip yürüyünce ses
const sesDur = (w: Dunya, dx: number, dy: number) => { let s = null; for (let i = 0; i < 6 && !w.character.opening.voice; i++) s = yuru(w, dx, dy, 30); return s ?? ''; };
for (const [ad, dx, dy] of [['batı', -1, 0], ['doğu', 1, 0], ['kuzey', 0, -1], ['güney', 0, 1]] as const) {
  const w = yeniDunya();
  bati(w);
  const o = w.character.opening;
  o.tries = 1;
  const t0 = w.minutes;
  const s = sesDur(w, dx, dy);
  bekle(`${ad}: yürüyüşün başında ses`, /yönünden.*kadın/.test(s) && w.minutes - t0 <= 5, s);
  bekle(`${ad}: elf açık edilmez`, !/elf|Lyra/.test(s) && !/\belf kad|Lyra/.test(durum(w).split('\n').filter((l: string) => l.startsWith('SAHNE (motor)')).join()));
  const op = openingOptions(['Çevreme bakıyorum.'], w.character, w.k);
  bekle(`${ad}: sese gitme seçeneği`, op[0] === 'Sesin geldiği yöne ilerlerim.' && secenek(w, op[0]) === 'ses', op.join('|'));
  for (const c of ['sese doğru gidiyorum', 'Bağıran kadına yardıma koşuyorum', 'sesi takip ediyorum']) bekle(`tanınır: ${c}`, secenek(w, c) === 'ses', secenek(w, c));
  for (const c of ['sese gitmiyorum', 'sessizce bekliyorum', 'sesten uzaklaşıyorum', 'Batıya yürüyorum']) bekle(`ses sayılmaz: ${c}`, secenek(w, c) !== 'ses', secenek(w, c));
  bekle(`${ad}: sese gidince elf, zarsız`, !applyOpening(ctx(w), 'ses').diceLog && o.stage === 'gozcu' && uzak(w, o.clearing) < 0.05, o.stage);
  yap(w, 'silah_yardim'); dovus(w);
  bekle(`${ad}: dövüş işler`, o.stage === 'sonra' || o.stage === 'siginak', o.stage);
}
{
  const w = yeniDunya();
  bati(w); yuru(w, -1, 0, 20);
  bekle('iz denenmeden ses yok', !w.character.opening.voice);
}
{
  // Sese aldırmayıp uzaklaşan oyuncu: ses hep orada, dönünce yeniden duyulur, sese yürüyerek de varılır
  const w = yeniDunya();
  bati(w);
  const o = w.character.opening;
  o.tries = 1;
  sesDur(w, 0, 1);
  for (let i = 0; i < 8; i++) { yuru(w, 0, 1, 30); clearEncounter(); }
  bekle('uzaklaşınca seçenek kalkar', uzak(w, o.clearing) > 1 && openingOptions(['a'], w.character, w.k).length === 1, uzak(w, o.clearing));
  bekle('uzaktan sese dönmek yolculuktur', secenek(w, 'Sesin geldiği yere dönüyorum') === 'yolculuk');
  w.minutes += 10 * 1440;
  for (let i = 0; i < 40 && o.stage === 'alan'; i++) {
    const a = Math.atan2(o.clearing.y - w.k.y, o.clearing.x - w.k.x);
    yuru(w, Math.cos(a), Math.sin(a), 30); clearEncounter();
  }
  bekle('günler sonra sese yürüyerek varılır', o.stage === 'gozcu', o.stage);
}
if (process.argv[2]) {
  // Oyuncunun kaydı: izi iki kez kaybetmiş, batıya uzaklaşmış
  const w = kayittan(process.argv[2]);
  bekle('kayıt: goblinlere dönmek gerçek yolculuk', secenek(w, 'goblinlerin oldugu yere donuyorum') === 'yolculuk');
  bekle('kayıt: kan izleri', secenek(w, 'Kan izlerini daha dikkatli inceleyerek yön tayin etmeye çalışıyorum') === 'yolculuk');
  const d = resolveDestination('savaş alanı', w.k, w.economy, openingPlaces(w.character, w.k));
  const s = sesDur(w, 1, 0);
  bekle('kayıt: hedef var, ses duyulur', !!d && /kadın/.test(s), s);
  console.log(s);
  bekle('kayıt: sese gidilir', secenek(w, 'Sesin geldiği yöne ilerlerim.') === 'ses' && (yap(w, 'ses'), w.character.opening.stage === 'gozcu'));
}
// --- Eski kayıt: görev yok, Lyra eskisi gibi
{
  const w = yeniDunya();
  delete w.character.opening;
  yuru(w, -1, 0, 60);
  bekle('eski kayıtta görev çıkmaz', w.character.opening === undefined && openingOptions(['a'], w.character, w.k).length === 1);
}
console.log(say, kacis);
console.log(`\n${gecen} geçti, ${kalan.length} kaldı`);
for (const k of [...new Set(kalan)]) console.log('  KALDI', k);
process.exit(kalan.length ? 1 : 0);
