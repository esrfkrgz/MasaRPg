/**
 * Takılan ve çelişen anlatıcı notları: sahneleri oynatır, aynı emrin ikinci kez gittiği ya da birbirini
 * bozan iki emrin aynı turda gittiği yerde kalır; modelsiz. Yeni bir sahne yazan buraya bir satır ekler.
 * Çalıştırma: npx tsx scripts/karar/tekrar.ts
 */
import { clearEncounter, forceEncounter, getEncounter } from '../../src/narrator/actions';
import { goblinEncounter, patrolEncounter } from '../../src/narrator/combat';
import { custodyAsk, custodyHeard } from '../../src/narrator/custody';
import { answerPlayer, applyImpressions, currentAnswer, getMinds, listenersFor, notesTold, parleyHandled, updateMinds, WANDERERS } from '../../src/narrator/npcMind';
import { meetLocal } from '../../src/narrator/party';
import { readByWords } from '../../src/narrator/reading';
import { describeStory } from '../../src/narrator/storyDirector';
import { bountyIn, prog } from '../../src/narrator/skills';
import { durum, sehirde, yeniDunya, zihinCtx, type Dunya } from './dunya';

let gecen = 0;
const kalan: string[] = [];
const bekle = (ad: string, ok: boolean, ne: unknown = '') => void (ok ? gecen++ : kalan.push(`${ad}: ${String(ne).slice(0, 700)}`));

/** Bir kez söylenip biten emirler ve olaylar */
const BIR_KEZ = /SORU SOR|YARDIM ET ve|YARDIM TEKLİF ET|TEKLİF ET|TALEP ET|SON UYARI|SÖYLE \(kendi|AZ ÖNCE \(motor|önünü kesip durmanı|silahını bırak!|KISA VE SOĞUK KONUŞ|YOLUNA DÖN|TESLİM ALIR|KABULLENİR|Bu arada devriyeye|az önce yaşandı/;
/** Aynı turda birlikte gidemeyecek iki emir */
const CELISEN: [RegExp, RegExp][] = [
  [/YARDIM E/, /önünü kesip durmanı|sabrı tükenmek|silahlarını çek/],
  [/GÖTÜRÜYOR: /, /AZ ÖNCE \(motor|önünü kesip durmanı/],
  [/CEVABI TART|KARŞILIK VER/, /SORU SOR|TEKLİF ET:/],
  [/\(düşman/, /SORU SOR|YARDIM E|DOSTÇA/],
  [/TESLİM ALIR/, /SON UYARI|\(düşman|saldırmaya karar|silahını bırak!/],
];

interface Tur { soz: string; metin: string }
function oyna(w: Dunya, soz: string, o: { etki?: number; dk?: number; anlatildi?: boolean } = {}): Tur {
  const z = zihinCtx(w);
  updateMinds(z);
  custodyHeard(w.economy, soz);
  answerPlayer(z, soz ? readByWords(soz, listenersFor(z, soz)) : null, soz);
  const metin = durum(w);
  if (o.anlatildi !== false) {
    custodyAsk(w.economy, '');
    notesTold(z);
    if (soz) applyImpressions(z, o.etki == null ? [] : [{ kisi: 'devriye', etki: o.etki }, ...Object.keys(getMinds()).filter((id) => id.startsWith('gz_')).map((id) => ({ kisi: id, etki: o.etki! }))]);
  }
  w.minutes += o.dk ?? 2;
  w.economy.lastSimMinutes = w.minutes;
  return { soz, metin };
}
const emirler = (t: string) => t.split('\n').flatMap((l) => (/BU TUR|AZ ÖNCE|KARŞILAŞMA|HİKÂYE SAHNESİ/.test(l) ? [l] : []));
function denetle(ad: string, turlar: Tur[]) {
  const once = new Map<string, number>();
  turlar.forEach((t, i) => {
    for (const l of emirler(t.metin)) {
      const k = l.match(BIR_KEZ)?.[0];
      if (!k) continue;
      const tam = l.includes('BU TUR NİYETİ') ? l.slice(l.indexOf('BU TUR NİYETİ')) : l;
      bekle(`${ad}: "${k}" yinelenmez (tur ${i + 1}, "${t.soz}")`, !once.has(tam), tam);
      once.set(tam, i);
    }
    for (const [a, b] of CELISEN) bekle(`${ad}: çelişmez ${a} × ${b} (tur ${i + 1})`, !(a.test(emirler(t.metin).join('\n')) && b.test(emirler(t.metin).join('\n'))), emirler(t.metin).join('\n'));
  });
}
const yeni = () => {
  const w = yeniDunya();
  delete w.character.opening;
  return w;
};
function yolcu(w: Dunya, tur: string) {
  const a = WANDERERS.find((x) => x.id === tur)!;
  const c = meetLocal(w.k, w.minutes, null as never, { ...a, race: 'insan' } as never);
  c.archetype = tur;
  c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 600 };
  return c;
}
const KAMP = { id: 1, name: 'Çürükdiş', population: 20, lootCopper: 0, x: 0, y: 0 };
const SOZLER = ['', "Adım Kael, yolumu kaybettim.", 'Teşekkür ederim.', 'Goblinler çok mu buralarda?', 'Anladım.', 'Peki.', 'Hayır, istemiyorum.'];

// --- Her devriye, her izlenim, her hâl: emir yinelenmez, çelişmez
for (const yer of ['Altınova', 'Yeşilkoru', 'Çamlıyuva', 'Başakbükü', 'Söğütçay'])
  for (const etki of [undefined, -1, 0, 1])
    for (const hal of ['iyi', 'susuz', 'yarali']) {
      const w = yeni();
      if (hal === 'susuz') w.character.needs.susuzluk = 70;
      if (hal === 'yarali') w.character.hp = 3;
      forceEncounter(patrolEncounter(yer, { wounded: hal === 'yarali' }));
      const t = SOZLER.map((s) => oyna(w, s, { etki }));
      denetle(`${yer} devriyesi, ${hal}, etki ${etki}`, t);
      bekle(`${yer}: soruyu sorar, cevabı tartar`, /SORU SOR/.test(t[0].metin) && /CEVABI TART/.test(t[1].metin), emirler(t[1].metin).join('\n'));
    }
// --- Yolcular
for (const tur of ['avci', 'haci', 'sifaci', 'tuccar', 'oduncu', 'parali'])
  for (const etki of [undefined, 1, 2]) {
    const w = yeni();
    yolcu(w, tur);
    denetle(`yolcu ${tur}, etki ${etki}`, SOZLER.map((s) => oyna(w, s, { etki })));
  }
// --- Satıcı "hayır"ı duyar
{
  const w = yeni();
  const c = yolcu(w, 'tuccar');
  getMinds()[c.id] = { stance: 'ticaret', at: w.minutes, why: '', impression: 0, asked: 1, answered: 1, dirty: false, questions: [] };
  const t = [oyna(w, ''), oyna(w, 'Hayır, istemiyorum.'), oyna(w, 'Anladım.'), oyna(w, '', { dk: 70 }), oyna(w, '')];
  denetle('satıcı', t);
  bekle('satıcı önce önerir', /TEKLİF ET/.test(t[0].metin));
  bekle('satıcı hayırı kabullenir', /KABULLENİR/.test(t[1].metin) && !/TEKLİF ET:/.test(t.slice(1).map((x) => x.metin).join()), emirler(t[1].metin).join('\n'));
}
// --- Anlatılamayan tur (model hatası) olayı ve soruyu kaybettirmez
{
  const w = yeni();
  forceEncounter(patrolEncounter('Altınova'));
  oyna(w, '', { anlatildi: false });
  bekle('anlatılamayan soru yeniden gider', /SORU SOR/.test(oyna(w, '').metin));
}
// --- Karşı soru: cevap verilir, soru aynı sözlerle yinelenmez, sonunda karar çıkar
{
  const w = yeni();
  forceEncounter(patrolEncounter('Altınova'));
  const t = ['', 'Siz kimsiniz?', 'Neden soruyorsunuz?', 'Peki.'].map((s) => oyna(w, s, { etki: 0 }));
  denetle('karşı soru', t);
  bekle('karşı soruda bekler', /BEKLE: /.test(t[1].metin), emirler(t[1].metin).join('\n'));
  bekle('karşı soru sonsuza dek sürmez', !/BEKLE: |SORU SOR/.test(t[3].metin), emirler(t[3].metin).join('\n'));
}
// --- Gözaltı: getiriliş ve karar birer kez; sorular sırayla
{
  const w = yeni();
  forceEncounter(patrolEncounter('Yeşilkoru'));
  const a = ['', 'Adım Kael, kayboldum.', 'Peki, geliyorum.', 'Şehir uzak mı?'].map((s) => oyna(w, s, { etki: 0 }));
  denetle('götürülme', a);
  bekle('götürülüyor', w.economy.custody?.stage === 'escort', JSON.stringify(w.economy.custody));
  clearEncounter();
  sehirde(w, 'yesilkoru', 'walls');
  const b = ['', 'Adım Kael, insanım.', 'Ormanda uyandım.', 'Kimseyi tanımıyorum.', 'Silahım yok.', 'Peki.', 'Anladım.'].map((s) => oyna(w, s, { etki: 0 }));
  denetle('sorgu', b);
  const q = b.map((t) => t.metin.match(/BU TUR CAERYTH:.*?: "([^"]+)"/)?.[1]).filter(Boolean);
  bekle('sorgunun her sorusu bir kez', q.length > 1 && new Set(q).size === q.length, q.join(' | '));
  bekle('getiriliş ilk turda anlatılır', /AZ ÖNCE/.test(b[0].metin) && !/AZ ÖNCE/.test(b[1].metin));
  bekle('karar anlatılır', b.some((t) => /SORGU SONUCU/.test(t.metin)));
}
// --- Sabrı tükenen devriye, uysal davranınca yatışır
{
  const w = yeni();
  forceEncounter(patrolEncounter('Altınova'));
  oyna(w, '');
  getEncounter()!.warnings = 1;
  bekle('uyarı durur', /sabrı tükenmek/.test(oyna(w, 'Peki.', { etki: 0 }).metin));
  oyna(w, 'Özür dilerim, adım Kael.', { etki: 2 });
  bekle('uyarı düşer', !/sabrı tükenmek/.test(oyna(w, 'Anladım.', { etki: 0 }).metin));
}
// --- Ödüllü oyuncu: teslim olmak anlaşılır
for (const yer of ['altinova', 'yesilkoru'] as const)
  for (const para of [0, 100, 5000])
    for (const soz of ['Teslim oluyorum.', 'Tamam, silahımı bırakıyorum.', 'Ellerimi havaya kaldırırım.', 'Silahımı bırakıp teslim olurum.']) {
      const w = yeni();
      w.character.money = para;
      prog(w.character).bounties.push({ sid: yer, amount: 200, reason: 'hırsızlık', since: w.minutes });
      forceEncounter(patrolEncounter(yer === 'altinova' ? 'Altınova' : 'Yeşilkoru', { bounty: 200 }));
      const ad = `teslim ${yer} ${para} "${soz}"`;
      const t = [oyna(w, '')];
      bekle(`${ad}: önce uyarır, sorgulamaz`, /SON UYARI/.test(t[0].metin) && !/SORU SOR|YARDIM/.test(t[0].metin), emirler(t[0].metin).join('\n'));
      t.push(oyna(w, soz));
      bekle(`${ad}: motor işler, zar atılmaz`, parleyHandled() && !!currentAnswer() && !getEncounter()?.hostile && !getEncounter()?.fighting);
      bekle(`${ad}: can gitmez`, w.character.hp === w.character.maxHp);
      if (yer === 'yesilkoru') bekle(`${ad}: gözaltı`, w.economy.custody?.stage === 'escort' && !!w.economy.custody.bound);
      else {
        t.push(oyna(w, 'Cezayı öderim.'));
        bekle(`${ad}: hesap görülür`, !getEncounter() && bountyIn(w.character, yer) === 200 - Math.min(200, para) && w.character.money === para - Math.min(200, para), `${w.character.money} ${bountyIn(w.character, yer)}`);
      }
      denetle(ad, t);
    }
for (const soz of ['Teslim olmam!', 'Silahımı bırakmam.', 'Saldırırım.', 'Kaçarım.']) {
  const w = yeni();
  prog(w.character).bounties.push({ sid: 'altinova', amount: 200, reason: 'hırsızlık', since: w.minutes });
  forceEncounter(patrolEncounter('Altınova', { bounty: 200 }));
  oyna(w, '');
  oyna(w, soz);
  bekle(`"${soz}" teslim sayılmaz`, getEncounter()!.hostile && !parleyHandled());
}
// --- Hikâye sahnesi: bir kez "az önce", sonra yalnızca yaşandığı yerde
{
  const w = yeni();
  sehirde(w, 'altinova', 'market');
  (prog(w.character) as never as { story: unknown }).story = { arcs: [{ id: 1, status: 'bitti', roles: {}, lastScene: { at: w.minutes, text: 'Bir kavga çıktı.' } }], cast: {} };
  const s = () => describeStory(w.character, w.k, w.minutes).join('\n');
  bekle('sahne ilk kez', /az önce yaşandı/.test(s()));
  notesTold(zihinCtx(w));
  bekle('sahne anlatıldı', /anlatıldı; yineleme/.test(s()), s());
  w.k.currentSettlement = null;
  bekle('uzaklaşınca sahne geride kalır', !s(), s());
}
// --- Goblinler
for (let i = 0; i < 12; i++) {
  const w = yeni();
  w.character.money = 50;
  forceEncounter(goblinEncounter(KAMP as never));
  denetle('goblin', ['', 'Gökyüzüne bakıyorum.', 'Durun.'].map((s) => oyna(w, s)));
}

for (const k of [...new Set(kalan.map((x) => x))].slice(0, 25)) console.log('KALDI', k);
console.log(`\n${gecen} geçti, ${kalan.length} kaldı`);
if (kalan.length) process.exitCode = 1;
