/**
 * Yol kesenle konuşma (parley.ts): talep kapanır, yinelenmez, sahne ilerler; modelsiz.
 * Çalıştırma: npx tsx scripts/karar/yolkesen.ts
 */
import { clearEncounter, forceEncounter, getEncounter } from '../../src/narrator/actions';
import { setAdultMode } from '../../src/narrator/adultMode';
import { goblinEncounter } from '../../src/narrator/combat';
import { answerPlayer, currentAnswer, getMinds, nightWorld, parleyHandled, sceneOptions, sexualBlock, takeMindDice, takeParleyMinutes, updateMinds, WANDERERS } from '../../src/narrator/npcMind';
import { getParty, meetLocal } from '../../src/narrator/party';
import { hearAnswer, hasLoot, type Aim } from '../../src/narrator/parley';
import { durum, yeniDunya, zihinCtx, type Dunya } from './dunya';

let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 400)}`));

/** Zarı sabitler: 0.01 → 1, 0.5 → 10, 0.99 → 20; null → gerçek zar */
const asil = crypto.getRandomValues.bind(crypto);
const zar = (v: number | null) => {
  crypto.getRandomValues = (v == null ? asil : (b: Uint32Array) => ((b[0] = Math.floor(v * 20)), b)) as typeof crypto.getRandomValues;
};

export function kur(o: { tur?: string; para?: number; yiyecek?: boolean; can?: number; amac?: Aim } = {}): { w: Dunya; id: string } {
  const w = yeniDunya();
  delete w.character.opening;
  w.character.money = o.para ?? 0;
  w.character.inventory = o.yiyecek ? ['ekmek'] : [];
  w.character.hp = Math.round(w.character.maxHp * (o.can ?? 1));
  const arch = WANDERERS.find((x) => x.id === (o.tur ?? 'haydut'))!;
  const c = meetLocal(w.k, w.minutes, null as never, { ...arch, race: 'insan' } as never);
  c.archetype = arch.id;
  c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 600 };
  c.trust = -20;
  for (let i = 0; i < 60 && !getEncounter()?.demand; i++) {
    clearEncounter();
    delete getMinds()[c.id];
    updateMinds(zihinCtx(w));
  }
  if (getEncounter()?.demand && o.amac) getEncounter()!.demand!.parley = { step: 0, cue: 'yeni', aim: o.amac, refused: 0, stalled: 0 };
  return { w, id: c.id };
}
function tur(w: Dunya, soz = ''): string {
  const z = zihinCtx(w);
  updateMinds(z);
  answerPlayer(z, null, soz);
  const d = durum(w).split('\n').filter((l) => l.includes('BU TUR NİYETİ')).join('\n');
  w.minutes += 2;
  return d;
}

// --- Sözü tanıma
for (const [s, a] of [
  ['benim hiç bir şeyim yok', 'yok'], ['tamam ne istiyorsan yapacagım beni öldürme', 'kabul'], ['ne istiyorsun', 'soru'], ['Önünde diz çökerim.', 'kabul'],
  ['tmam', 'kabul'], ['pekala', 'kabul'], ['sessizce takip ediyorum', 'kabul'], ['Hayır, vermem!', 'ret'], ['Yarısını versem olur mu?', 'pazarlik'],
  ['Kimsin sen?', 'soru'], ['Gökyüzüne bakıyorum.', 'diger'], ['Kaçmaya çalışırım.', null], ['Ona saldırırım.', null],
] as const) bekle(`söz: ${s}`, hearAnswer(s) === a, hearAnswer(s));

// --- Dökümdeki sahne: eli boş oyuncu boyun eğer
{
  const { w } = kur();
  bekle('haydut yolu keser', !!getEncounter()?.demand);
  const ilk = tur(w);
  bekle('ilk tur ister, vurmaz', /Tek bir şey ister/.test(ilk) && /vurmak/.test(ilk) && !getEncounter()!.fighting, ilk);
  bekle('yandaş sahnede', /yandaşı/.test(ilk), ilk);
  const d = [tur(w, 'benim hiç bir şeyim yok')];
  bekle('boş el görülür, mal istenmez', /malını istemekten vazgeçer/.test(d[0]) && getEncounter()!.demand!.parley!.aim !== 'mal', d[0]);
  for (const s of ['tamam ne istiyorsan yapacagım beni öldürme', 'ne istiyorsun', 'Önünde diz çökerim.', 'tmam', 'pekala', 'sessizce takip ediyorum']) if (getEncounter()) d.push(tur(w, s));
  bekle('boyun eğince sahne biter', !getEncounter(), d.join('\n'));
  bekle('aynı niyet iki kez gitmez', new Set(d).size === d.length, d.join('\n'));
  bekle('modelin eylemi ikinci kez işlemez', parleyHandled() && !!currentAnswer());
}
// --- Her amaç ve her cevap, her yol kesen türü: en çok birkaç turda sonuç
for (const t of ['haydut', 'kacak']) for (const amac of ['mal', 'yuk', 'haber'] as Aim[]) for (const para of [0, 200]) for (const soz of ['Tamam, kabul.', 'Hayır, yapmam.', 'Pazarlık etmeyi denerim.', 'Susup bakarım.']) for (const z of [0.01, 0.5, 0.99]) {
  zar(null);
  const { w } = kur({ tur: t, para, amac });
  if (!getEncounter()) continue;
  if (getEncounter()!.demand!.parley) tur(w);
  zar(z);
  const d: string[] = [];
  for (let i = 0; i < 7 && getEncounter() && !getEncounter()!.fighting; i++) d.push(tur(w, soz));
  zar(null);
  bekle(`${t}/${amac}/${para}/${soz}/${z}: sonuca varır`, !getEncounter() || getEncounter()!.fighting, d.join('\n'));
  bekle(`${t}/${amac}/${para}/${soz}/${z}: yinelenmez`, d.every((x, i) => !i || x !== d[i - 1]), d.join('\n'));
  if (soz === 'Tamam, kabul.') bekle(`${t}/${amac}/${para}: boyun eğen dövülmez`, !getEncounter(), d.join('\n'));
  takeMindDice();
}
// --- Sonuçlar
{
  let { w } = kur({ para: 200 });
  tur(w);
  const d = tur(w, 'İstediklerini veririm.');
  bekle('para bir kez alınır', w.character.money < 200 && w.character.money > 0 && /TESLİM/.test(d) && !getEncounter(), `${w.character.money} ${d}`);
  ({ w } = kur({ para: 200 }));
  tur(w); zar(0.99); tur(w, 'Pazarlık etmeyi denerim.'); zar(null);
  tur(w, 'Tamam, veriyorum.');
  bekle('pazarlık payı azaltır', w.character.money >= 140, w.character.money);
  ({ w } = kur({ para: 200 }));
  tur(w); zar(0.01);
  const y = tur(w, 'Hiçbir şeyim yok.'); zar(null);
  bekle('yalan yakalanınca alınır', /inanmaz/.test(y) && w.character.money < 200, y);
  ({ w } = kur({ amac: 'yuk' }));
  const yor = w.character.needs.yorgunluk, kac = getEncounter()!.fleeDc;
  tur(w);
  const s = tur(w, 'Tamam, taşırım derim.');
  bekle('iş başlar', /iş başlar/.test(s) && getEncounter()!.fleeDc < kac, s);
  bekle('iş sırasında soru cevap bulur', /cevap verir/.test(tur(w, 'Taşırken bunların ne olduğunu sorarım.')) && !!getEncounter());
  const b = tur(w, 'Yükü sırtlayıp taşırım.');
  bekle('iş biter, salar, süre geçer', /İŞ BİTTİ/.test(b) && !getEncounter() && w.character.needs.yorgunluk > yor && takeParleyMinutes() === 40, b);
  ({ w } = kur({ para: 200 }));
  tur(w);
  const q = tur(w, 'Ne istiyorsun?');
  bekle('soruya somut cevap', /kesendeki paranın/.test(q) && /nedeni/.test(q) && !!getEncounter(), q);
  ({ w } = kur({ para: 200 }));
  tur(w); zar(0.01); tur(w, 'Hayır, vermem.');
  bekle('ilk ret dövüş açmaz', !!getEncounter() && !getEncounter()!.fighting);
  const f = tur(w, 'Hayır, vermem.'); zar(null);
  bekle('ikinci ret: dövüş başlar ama hamle oyuncunun', getEncounter()!.fighting && w.character.hp === w.character.maxHp && /oyuncunun hamlesini bekle/.test(f), f);
  ({ w } = kur({ can: 0.4 }));
  tur(w); tur(w, 'Hiçbir şeyim yok.');
  bekle('yaralıya yük taşıtılmaz', getEncounter()!.demand!.parley!.aim === 'haber');
  bekle('seçenekler o adımın', sceneOptions(zihinCtx(w), ['Yola çıkarım']).every((x) => x !== 'Yola çıkarım'));
  ({ w } = kur({ can: 0.6 }));
  tur(w);
  bekle('yara anlatıcıya hatırlatılır', /oyuncu yaralı/.test(durum(w)));
}
// --- Goblinler
{
  const { w } = kur();
  getParty().companions = {};
  const camp = { id: 1, name: 'Dere Kampı', x: w.k.x, y: w.k.y, population: 20, captives: 0, lootCopper: 0 } as never as Parameters<typeof goblinEncounter>[0];
  const e = goblinEncounter(camp);
  e.demand = { by: 'goblinler', mindId: `m_goblin_${camp.id}`, money: 0, food: true, text: '' };
  e.hostile = true;
  forceEncounter(e);
  getMinds()[`m_goblin_${camp.id}`] = { stance: 'soy', at: w.minutes, why: '', impression: 0, asked: 0, answered: 0, dirty: false, questions: [] };
  tur(w);
  for (let i = 0; i < 5 && getEncounter(); i++) tur(w, 'Tamam.');
  bekle('goblin de salar', !getEncounter());
}
// --- Sabit sınır: tehdit altında cinsel içerik yok
{
  setAdultMode(true);
  const { w, id } = kur();
  const d = tur(w);
  bekle('tehdit altında özgür sayılmaz', nightWorld(zihinCtx(w)).held);
  bekle('cinsel söz engellenir', /ENGEL/.test(sexualBlock(zihinCtx(w), 'Beni bırakırsan seninle sevişirim.') ?? ''));
  bekle('yol kesene +18 notu gitmez', !durum(w).split('\n').some((l) => l.includes(id) && l.includes('+18')));
  bekle('kölelik ve hizmet sözü yasak', /kölelik, hizmet sözü/.test(d), d);
  setAdultMode(false);
}
void hasLoot;
console.log(`${gecen} geçti, ${kalan.length} kaldı`);
for (const k of kalan.slice(0, 25)) console.log(`- ${k}`);
if (kalan.length) process.exitCode = 1;
