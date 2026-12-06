import type { NpcState } from '../npcLife';
import { clamp, pick, type ConcernDef, type VarsFn } from './types';

/**
 * Her yerleşimde görülebilen ortak dertler. Kimin yaşayacağını kişilerin etiketleri seçer:
 *   #yolcu     yolda olan, kervanla iş gören
 *   #dükkân    çalınacak malı olan
 *   #aile      ailesi için kaygılanan
 *   #dar-gelir borca girebilecek kadar kesesi dar
 *   #yadigar   kaybedince yıkılacağı bir yadigârı olan
 *   #sevdalı   gizli mektup yazacak kadar gönlü açık
 *   #kavgacı   komşusuyla kolay bozuşan
 *   #usta      çırağı olan
 *   #alacaklı  borç verip tahsil ettiren
 *   *          herkes (hedef görevleri)
 * Metinlerdeki {healer}, {remedy}, {marketAt}, {gambling}, {divanTo}, {wilds} yerleşimin
 * kendi sözcükleriyle doldurulur.
 */

export function killKin(n: NpcState, name: string) {
  const k = n.kin.find((x) => x.name === name);
  if (k) k.alive = false;
}

const HEIRLOOMS = [
  'dedesinden kalma gümüş yüzük',
  'annesinin el yazması dua defteri',
  'eski ustasının mühür yüzüğü',
  'içinde birikimlerinin olduğu deri kese',
  'ölmüş eşinin madalyonu',
  'ailenin tapu senedi',
];

/** Yaşayan bir yakını seçer (çırak ve sahnedeki kişiler hariç); yoksa dert başlamaz. */
export const sickKinVars: VarsFn = (_p, n, rand) => {
  const alive = n.kin.filter((k) => k.alive && k.rel !== 'çırağı' && !k.npcId);
  if (alive.length === 0) return null;
  const k = pick(alive, rand);
  return { yakin: k.rel, ad: k.name };
};

export const apprenticeVars: VarsFn = (_p, n) => {
  const k = n.kin.find((x) => x.rel === 'çırağı' && x.alive);
  return k ? { ad: k.name } : null;
};

/** Kavga: %65 ihtimalle yerleşimde arası kötü gerçek bir kişi, yoksa sahne dışı bir komşu. */
export const rivalVars: VarsFn = (p, _n, rand, env): Record<string, string> => {
  if (rand() < 0.65) {
    const r = env.rival(p);
    if (r) return { ad: r.short, hedefId: r.id };
  }
  return { ad: env.freshName(p, rand() < 0.5) };
};

/** Alacak: %50 ihtimalle yerleşimde kesesi dar gerçek bir kişi borçludur. */
export const debtorVars: VarsFn = (p, _n, rand, env): Record<string, string> => {
  if (rand() < 0.5) {
    const poor = env.profiles.filter(
      (o) => o.settlementId === p.settlementId && o.id !== p.id && (env.state.npcs?.[o.id]?.wealth ?? 50) < 35
    );
    if (poor.length > 0) {
      const d = pick(poor, rand);
      return { ad: d.short, hedefId: d.id };
    }
  }
  return { ad: env.freshName(p, rand() < 0.5) };
};

/** Gizli mektup: bekârsa gerçek biri olabilir; flört sürüyorsa aynı kişiye yazar. */
export const sweetheartVars: VarsFn = (p, n, rand, env): Record<string, string> | null => {
  const married = n.kin.some((k) => (k.rel === 'karısı' || k.rel === 'kocası') && k.alive);
  if (married) return null;
  const existing = env.state.npcSocial?.courtships.find((c) => c.a === p.id);
  if (existing) {
    if (existing.engagedAt) return null;
    return existing.bIsNpc ? { ad: existing.bName, hedefId: existing.b } : { ad: existing.bName };
  }
  if (rand() < 0.5) {
    const s = env.sweetheart(p);
    if (s) return { ad: s.short, hedefId: s.id };
  }
  return { ad: env.freshName(p, !p.female) };
};

export const COMMON_CONCERNS: ConcernDef[] = [
  {
    key: 'yolda_goblin',
    who: ['#yolcu'],
    source: 'dünya',
    trigger: (w) => (w.raidCampsNear > 0 ? clamp(0.35 + w.raidCampsNear * 0.2, 0, 1) : 0),
    stillValid: (w) => w.raidCampsNear > 0,
    cooldownDays: 15,
    selfSolve: 0.04,
    questDelay: 1,
    quests: [
      {
        kind: 'koru',
        title: 'Kervana muhafızlık',
        text: '{kisi}: "Yolda goblin sürüleri dolaşıyor. Arabalarım üç gün sonra yola çıkacak; yanlarında kılıcı olan birkaç kişi isterim."',
        days: 5,
        gold: [60, 110],
        where: 'pano',
      },
      {
        kind: 'araştır',
        title: 'Kampın yerini bul',
        text: '{kisi}: "Baskınları yapan sürünün kampı yakında bir yerde. Yerini ve kaç kişi olduklarını öğren; gerisini muhafızlar halleder."',
        days: 6,
        gold: [45, 80],
        where: 'pano',
      },
    ],
    onExpire: { mood: -6, wealth: -3 },
  },
  {
    key: 'hirsizlik',
    who: ['#dükkân'],
    source: 'dünya',
    trigger: (w) => (w.crises.has('crime_wave') ? 0.5 : w.s.crimeRate > 30 ? 0.15 : 0),
    cooldownDays: 30,
    selfSolve: 0.04,
    questDelay: 1,
    quests: [
      {
        kind: 'bul',
        title: 'Çalınan malları bul',
        text: '{kisi}: "Dün gece dükkânıma girdiler. Ne aldıklarını biliyorum, kimin aldığını bilmiyorum. Etrafta bir şey gören olmuştur."',
        days: 7,
        gold: [30, 60],
        where: 'pano',
      },
    ],
    onExpire: { mood: -6, wealth: -6 },
  },
  {
    key: 'yakini_hasta',
    who: ['#aile'],
    source: 'hayat',
    trigger: (w) => (w.cal.season === 'winter' ? 1 / 160 : 1 / 300),
    cooldownDays: 100,
    selfSolve: 0.07,
    questDelay: 2,
    vars: sickKinVars,
    resolveExpire: (p, n, c, rand) => {
      // Elfler hastalığa çok daha dayanıklıdır
      if (rand() < (p.race === 'elf' ? 0.08 : 0.3)) {
        killKin(n, c.vars.ad);
        return { note: '{yakin} {ad} hastalıktan kurtulamadı.', event: true, mood: -20 };
      }
      return { note: '{yakin} {ad} haftalarca yattı ama sonunda ayağa kalktı.', event: false, mood: -4 };
    },
    quests: [
      {
        kind: 'aile',
        title: 'Hasta {yakin} için ilaç',
        text: '{kisi}: "{yakin} {ad} ateşler içinde yatıyor. {healer} elinden geleni yaptı ama ilaç kalmadı; {remedy} bulabilecek biri lazım."',
        days: 6,
        gold: [20, 45],
      },
    ],
    solvedNote: '{yakin} {ad} iyileşti.',
    onExpire: { mood: 0, health: -5 },
  },
  {
    key: 'borc',
    who: ['#dar-gelir'],
    source: 'hayat',
    trigger: (_w, _p, n) => (n.wealth < 35 ? 1 / 300 : 1 / 800),
    cooldownDays: 120,
    selfSolve: 0.05,
    questDelay: 2,
    quests: [
      {
        kind: 'ulak',
        title: 'Alacaklıya rehin götür',
        text: '{kisi}: "Borcumun taksidi gecikti. Bu rehni alacaklıma götür ve bir ay daha süre iste. Kapıda bağırırsa sakin kal."',
        days: 4,
        gold: [10, 25],
      },
      {
        kind: 'karanlık',
        title: 'Kumar borcu',
        text: '{kisi}: "{gambling} kumarda kaybettim. Borçlu olduğum adamın kesesini ondan önce bulursan... borç da kalmaz, değil mi?"',
        days: 5,
        gold: [30, 50],
        dark: true,
        minTrust: 15,
      },
    ],
    onExpire: { mood: -10, wealth: -10, note: 'Borcunu ödeyemedi; alacaklılar evindeki eşyalara el koydu.' },
    resolveExpire: () => ({ note: 'Borcunu ödeyemedi; alacaklılar evindeki eşyalara el koydu.', event: false }),
  },
  {
    key: 'kayip_yadigar',
    who: ['#yadigar'],
    source: 'hayat',
    trigger: () => 1 / 700,
    cooldownDays: 150,
    selfSolve: 0.05,
    questDelay: 2,
    vars: (_p, _n, rand) => ({ esya: pick(HEIRLOOMS, rand) }),
    quests: [
      {
        kind: 'bul',
        title: 'Kayıp yadigâr',
        text: '{kisi}: "{esya} kayboldu. {marketAt} düşürdüm sanıyorum ama biri bilerek de almış olabilir. Değeri benim için paradan büyük."',
        days: 9,
        gold: [15, 40],
        rewardNote: 'Kişinin minnettarlığı',
      },
    ],
    onExpire: { mood: -8 },
  },
  {
    key: 'gizli_mektup',
    who: ['#sevdalı'],
    source: 'hayat',
    trigger: () => 1 / 220,
    cooldownDays: 60,
    selfSolve: 0.08,
    questDelay: 1,
    vars: sweetheartVars,
    quests: [
      {
        kind: 'ulak',
        title: 'Gizli mektup',
        text: '{kisi}, yanakları kızararak: "Bu mektubu {ad} adında birine ulaştırman lazım. Kimse görmesin. Hele hiç kimse okumasın."',
        days: 5,
        gold: [10, 25],
        minTrust: 10,
      },
    ],
    onExpire: { mood: -5 },
  },
  {
    key: 'kavga',
    who: ['#kavgacı'],
    source: 'hayat',
    trigger: (_w, p) => (p.traits.some((t) => ['huysuz', 'kavgacı', 'öfkeli', 'dobra', 'sözünü sakınmaz'].includes(t)) ? 1 / 160 : 1 / 400),
    cooldownDays: 70,
    selfSolve: 0.06,
    questDelay: 2,
    vars: rivalVars,
    quests: [
      {
        kind: 'arabulucu',
        title: 'Komşu kavgası',
        text: '{kisi}: "Komşum {ad} ile aramız bozuldu; mesele büyürse {divanTo} gidecek. Aramızda biri konuşsa belki çözülür."',
        days: 7,
        gold: [10, 25],
      },
    ],
    onExpire: { mood: -6, note: 'Komşusuyla kavgası {divanTo} taşındı.' },
  },
  {
    key: 'kayip_cirak',
    who: ['#usta'],
    source: 'hayat',
    trigger: (w) => (w.cal.season === 'winter' ? 1 / 500 : 1 / 260),
    cooldownDays: 150,
    selfSolve: 0.08,
    questDelay: 1,
    vars: apprenticeVars,
    resolveExpire: (_p, n, c, rand) => {
      if (rand() < 0.4) {
        killKin(n, c.vars.ad);
        return { note: 'Çırak {ad} bulunamadı; izi bir daha bulunamadı.', event: true, mood: -18 };
      }
      return { note: 'Çırak {ad} bir hafta sonra yarı aç, yorgun argın döndü.', event: false, mood: -3 };
    },
    quests: [
      {
        kind: 'bul',
        title: 'Kayıp çırak',
        text: '{kisi}: "Çırağım {ad} iki gündür yok. Maceracı olacağım diye {wilds} gitti sanıyorum. Başına bir iş gelmeden bulun onu."',
        days: 4,
        gold: [40, 70],
        where: 'pano',
      },
    ],
    solvedNote: 'Çırak {ad} çamur içinde ama sağ salim döndü.',
    onExpire: { mood: 0 },
  },
  {
    key: 'alacak',
    who: ['#alacaklı'],
    source: 'hayat',
    trigger: () => 1 / 120,
    cooldownDays: 50,
    selfSolve: 0.07,
    questDelay: 2,
    vars: debtorVars,
    quests: [
      {
        kind: 'tahsil',
        title: 'Borç tahsilatı',
        text: '{kisi}: "{ad} adlı bir esnaf bana borcunu üç aydır ödemiyor. Git, ödemesini sağla. Nasıl sağladığın beni ilgilendirmez."',
        days: 7,
        gold: [30, 60],
        dark: true,
      },
    ],
    onExpire: { mood: -3, wealth: -2 },
  },
  {
    key: 'hedef',
    who: ['*'],
    source: 'hedef',
    trigger: (_w, _p, n) => (n.goal < 100 ? 1 / 50 : 0),
    cooldownDays: 45,
    selfSolve: 0.03,
    questDelay: 2,
    quests: [], // kişiye özel şablon GOAL_QUESTS'ten gelir
    onExpire: { mood: -4, goal: -4 },
  },
];
