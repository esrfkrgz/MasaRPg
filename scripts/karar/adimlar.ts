/**
 * Adım adım sahneler (beats.ts): yoldaş hikâyeleri ve yardım teklif eden yabancılar, modelsiz.
 * Çalıştırma: npx tsx scripts/karar/adimlar.ts
 */
import { COMPANION_SEEDS } from '../../src/narrator/companions';
import { partsOf } from '../../src/narrator/beats';
import { answerPlayer, currentAnswer, getMinds, sceneOptions, sceneSays, updateMinds } from '../../src/narrator/npcMind';
import { getParty, stepParty, storyTeller, takeStoryDice, talkMember } from '../../src/narrator/party';
import { readByWords } from '../../src/narrator/reading';
import { durum, yeniDunya, yolda, zihinCtx, type Dunya } from './dunya';

let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 600)}`));

function tur(w: Dunya, id: string, soz = ''): string {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, soz ? readByWords(soz, [{ id, name: getParty().companions[id].name, occupation: '' }]) : null, soz);
  w.minutes += soz ? 1 : 0;
  return durum(w).split('\n').find((l: string) => l.startsWith('- ') && l.includes('BU TUR NİYETİ:')) ?? '';
}
function partide(id: string, trust: number) {
  const w = yeniDunya();
  delete w.character.opening;
  const c = getParty().companions[id];
  c.status = 'partide'; c.trust = trust; c.roadSpot = null; c.joinedAt = w.minutes;
  return { w, c };
}
/** Koşulları tutan bir saatte kişisel işi başlat */
function isBasla(w: Dunya, id: string) {
  const c = getParty().companions[id];
  const step = COMPANION_SEEDS.find((s) => s.id === id)!.quest[c.questStep];
  c.questTryAt = -1e9; c.promised = true;
  w.k.currentSettlement = step.sid ?? null;
  const notes: string[] = [];
  for (let i = 0; i < 3 && !c.story && c.questFoeStep == null; i++) {
    w.minutes += 60;
    const act = step.ctx && !step.ctx.includes('kamp') ? 'walk' : 'rest';
    const r = stepParty({ k: w.k, economy: w.economy, character: w.character, minutes: w.minutes, forestCover: 90, terrain: 'forest', activity: act, place: null, distKm: () => 12, hostile: false } as never, 60);
    notes.push(...r.notes.filter((n) => n.startsWith('KİŞİSEL İŞ')), ...r.dice.map((d) => d.text).filter((t) => / için/.test(t)));
  }
  return notes.join(' ');
}

// --- Sır: parça parça, ancak dinlenince
for (const s of COMPANION_SEEDS) for (const [i, sir] of s.secrets.entries()) {
  const { w, c } = partide(s.id, 90);
  c.secretsKnown = i;
  const r = talkMember(c, 'gecmis', w.character, w.minutes);
  const p = partsOf(sir.text);
  const ad = `${s.name} sır ${i + 1}`;
  bekle(`${ad}: ilk cevapta sır yok`, c.secretsKnown === i && !!c.story && !p.some((x) => r.text.includes(x)), r.text);
  let n = tur(w, s.id);
  bekle(`${ad}: önce yalnız işaret`, !p.some((x) => n.includes(x)) && /HAREKETİ/.test(n), n);
  for (const [j, x] of p.entries()) {
    n = tur(w, s.id, 'Sözünü kesmeden dinlerim.');
    bekle(`${ad}: ${j + 1}. parça tek başına`, n.includes(x) && p.every((y, q) => q === j || !n.split('YOLDAŞ')[0].includes(y)), n);
    bekle(`${ad}: ancak sonunda öğrenilir`, c.secretsKnown === (j === p.length - 1 ? i + 1 : i), c.secretsKnown);
  }
  n = tur(w, s.id, 'Sözünü kesmeden dinlerim.');
  bekle(`${ad}: sonunda görüş sorar`, /ne düşündüğünü sorar/.test(n), n);
  n = tur(w, s.id, 'Anlattığı için teşekkür ederim.');
  bekle(`${ad}: kapanır`, /orada bırakır/.test(n) && !!currentAnswer(), n);
  tur(w, s.id);
  bekle(`${ad}: biter`, !c.story);
}
// --- Kesilen, kabalıkla kapanan, unutulan sır
{
  const { w, c } = partide('yd_lyra', 90);
  const basla = () => { talkMember(c, 'gecmis', w.character, w.minutes); tur(w, 'yd_lyra'); tur(w, 'yd_lyra', 'Aklından ne geçtiğini sorarım.'); };
  basla();
  let n = tur(w, 'yd_lyra');
  bekle('susunca devam etmez', c.story?.step === 1 && /zorunda değil/.test(n), n);
  bekle('başka iş ilerletmez', (tur(w, 'yd_lyra', 'Odun topluyorum.'), c.story?.step === 1), c.story?.step);
  n = tur(w, 'yd_lyra', 'Konuyu değiştiririm.');
  bekle('konu değişince kapanır, sır öğrenilmez', /devamını getirmez/.test(n) && c.secretsKnown === 0, n);
  tur(w, 'yd_lyra');
  basla();
  const g = c.trust;
  n = tur(w, 'yd_lyra', 'Sen aptal mısın, defol!');
  bekle('kaba söz kapatır, güven düşer', /ağrına/.test(n) && c.trust < g && c.secretsKnown === 0, n);
  tur(w, 'yd_lyra');
  basla();
  w.minutes += 5 * 60;
  bekle('unutulan hikâye kapanır, sonra yeniden açılabilir', !storyTeller(w.minutes) && !c.story && (basla(), !!c.story));
  const z = zihinCtx(w);
  bekle('seçenekler sahneden gelir', sceneOptions(z, ['Sığınağa gidiyorum']).every((x) => sceneSays(z, x)), sceneOptions(z, ['a']).join('|'));
  c.wish = { kind: 'konus', text: 'biraz dinlenmek', at: w.minutes } as never;
  const d = talkMember(c, 'dert', w.character, w.minutes).text, d2 = talkMember(c, 'dert', w.character, w.minutes).text;
  bekle('dertler tek tek', d.includes('dinlenmek') && !d.includes('kork') && d !== d2, `${d} // ${d2}`);
}
// --- Kişisel işler: sonuç oyuncunun karşılığından önce gelmez
for (const s of COMPANION_SEEDS) for (let i = 0; i < s.quest.length; i++) {
  const q = s.quest[i];
  const { w, c } = partide(s.id, 95);
  c.questStep = i;
  const not = isBasla(w, s.id);
  const ad = `${s.name} iş ${i + 1}`;
  if (q.foe) { bekle(`${ad}: düşman eskisi gibi`, c.questFoeStep === i, not); continue; }
  bekle(`${ad}: başlar, sonuç yok`, !!c.story && c.questStep === i && !/d20/.test(not) && (!q.learn || !c.learned.includes(q.learn)), not);
  if (!c.story) continue;
  tur(w, s.id);
  let k = 0;
  while (c.story && c.story.close == null && k++ < 9) tur(w, s.id, q.check ? 'Tamam, şimdi yapalım derim.' : 'Sözünü kesmeden dinlerim.');
  const zar = takeStoryDice();
  bekle(`${ad}: biter`, q.check ? zar.length === 1 && c.questStep === (zar[0].success ? i + 1 : i) : c.questStep === i + 1, `${c.questStep} ${k} ${JSON.stringify(c.story)}`);
  if (q.learn && c.questStep > i) bekle(`${ad}: öğrenilir`, c.learned.includes(q.learn));
}
{
  const { w, c } = partide('yd_lyra', 95);
  c.questStep = 2;
  isBasla(w, 'yd_lyra');
  tur(w, 'yd_lyra');
  tur(w, 'yd_lyra', 'Şimdi değil, sonra yaparız derim.');
  bekle('ertelenen iş zar atmaz', !takeStoryDice().length && c.questStep === 2 && c.story?.close != null);
}
// --- Yabancı: fark eder, teklif eder, istenince yapar
{
  let teklif = 0;
  for (let i = 0; i < 30; i++) {
    const w = yeniDunya();
    delete w.character.opening;
    const c = yolda(w, 'yd_lyra', { guven: 60 });
    w.character.needs.susuzluk = 70;
    let n = tur(w, c.id);
    const m = getMinds()[c.id];
    if (m.stance !== 'yardim') continue;
    teklif++;
    bekle('önce fark eder, vermez', w.character.needs.susuzluk === 70 && /fark eder/.test(n) && !/BU TUR NİYETİ:.*matara/.test(n), n);
    n = tur(w, c.id, 'Merhaba, adım Kaelen.');
    bekle('sonra teklif eder', /suyundan verebileceğini/.test(n) && w.character.needs.susuzluk === 70, n);
    if (i % 2) {
      n = tur(w, c.id, i % 4 === 1 ? 'Kabul ederim.' : 'Biraz su isterim.');
      bekle('kabul edince verir', w.character.needs.susuzluk < 70 && /mata/.test(n) && !m.offer, n);
    } else {
      n = tur(w, c.id, i % 4 ? 'Gerek yok, teşekkür ederim.' : 'Hayır, istemem.');
      bekle('istemezse vermez', w.character.needs.susuzluk === 70 && !m.offer, n);
    }
  }
  bekle('teklif eden oldu', teklif > 0, teklif);
  const w = yeniDunya();
  delete w.character.opening;
  const c = yolda(w, 'yd_lyra', { guven: 60 });
  w.character.hp = 1;
  tur(w, c.id);
  bekle('ölmek üzere olana hemen yardım', w.character.hp > 1 || getMinds()[c.id].stance !== 'yardim', getMinds()[c.id].stance);
  const y = yeniDunya();
  delete y.character.opening;
  yolda(y, 'yd_lyra', { guven: 60 });
  let n = tur(y, 'yd_lyra');
  bekle('yolu kendiliğinden tarif etmez', !/km/.test(n.split('BU TUR NİYETİ')[1] ?? ''), n);
  n = tur(y, 'yd_lyra', 'Bana yolu tarif etmesini isterim.');
  bekle('isteyince tarif eder', /YARDIM EDER.*km/.test(n), n);
}
console.log(`${gecen} geçti, ${kalan.length} kaldı`);
for (const k of [...new Set(kalan)].slice(0, 14)) console.log('  KALDI', k);
process.exit(kalan.length ? 1 : 0);
