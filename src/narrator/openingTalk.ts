import type { Beat, Heard } from './beats';

/**
 * Lyra ile ilk konuşmalar: ortak adım adım sahne mekaniğinin (beats.ts) adımları.
 *
 * Teşekkür, davet, ad, yemek ve ders teklifi ayrı turlarda, oyuncu karşılık verdikçe gelir.
 */

/** Dövüşten sonra 0-3, yolda 4-5, sığınakta 10-14, oyuncu onu bırakıp kaçtıysa sığınakta 20-22 */
export type TalkStep = 0 | 1 | 2 | 3 | 4 | 5 | 10 | 11 | 12 | 13 | 14 | 20 | 21 | 22;

const LEAVE = 'Onu burada bırakıp kendi yoluma giderim.';

const BEATS: Record<TalkStep, Beat> = {
  0: {
    niyet: 'Nefes nefese, bıçağını indirmeden bir adım geride durur. Bir yabancının neden araya girdiğini anlamıyor. Tek kısa soru sorar: kimsin, neden karıştın?',
    yok: 'teşekkür, davet, sığınak, kendi adı',
    options: ['Silahımı indirip ona zarar vermeyeceğimi söylerim.', 'Yarasına bakmayı teklif ederim.', 'Kim olduğunu sorarım.', LEAVE],
  },
  1: {
    niyet: 'Teşekkürü tek sözcüktür, kurudur, söylemesi zor gelir.',
    hareket: 'bıçağını yavaşça indirir, kolundaki kanı eliyle bastırır',
    yok: 'davet, sığınak, kendi adı, ders teklifi',
    options: ['Yarasını sarmasına yardım ederim.', 'Goblinlerin onu neden sıkıştırdığını sorarım.', LEAVE],
  },
  2: {
    niyet: 'Ağaçlara kulak verir; kaçanların dönebileceğini söyler. Oyuncunun yalın ayağına ve üstündeki gömleğe bakar, gidecek bir yeri olup olmadığını sorar.',
    yok: 'davet, sığınak, kendi adı, ders teklifi',
    options: ['Gidecek bir yerim olmadığını söylerim.', 'Tek başına yürüyüp yürüyemeyeceğini sorarım.', LEAVE],
  },
  3: {
    niyet: 'Bir an tartar, sonra isteksizce teklif eder: yakında saklanacak bir yeri var, bu gece gelebilir. Tek şartı var: yerini kimseye söylemeyecek.',
    yok: 'kendi adı, yemek, ders teklifi',
    options: ['Elf kadınla birlikte sığınağına giderim.', 'Neden bana güvendiğini sorarım.', LEAVE],
  },
  4: {
    niyet: 'Bir ağaca yaslanıp soluklanır, yardım istemez. Oyuncuya yandan bakıp tek bir şey sorar: yalın ayak, bu ormanın ortasında ne işi var?',
    yok: 'kendi adı, ders teklifi, sığınağa varış',
    options: ['Nereden geldiğimi bilmediğimi söylerim.', 'Koluna girip ona destek olurum.', 'Yola devam ederiz.'],
  },
  5: {
    niyet: 'Duyduğunu tartar, kısa ve kuru bir söz söyler (inanmadığı şeyi yüzüne vurmaz ama aklının bir köşesine yazar). Yürümeye hazır olduğunu belli eder.',
    yok: 'kendi adı, ders teklifi, sığınağa varış',
    options: ['Yola devam ederiz.', 'Yarasının nasıl olduğunu sorarım.'],
  },
  10: {
    niyet: 'Kendi yerinde bile tetikte; kimseyi buraya getirmeye alışık değil. Oturacak yeri gösterir, yalnızca bunu söyler ve ocağın yanına çöker.',
    yok: 'kendi adı, su, yemek, ders teklifi, minnet sözleri',
    options: ['Gösterdiği yere otururum.', 'Yarasını sarmayı teklif ederim.', 'Burada yalnız mı yaşadığını sorarım.'],
  },
  11: {
    niyet: 'Suyu içmesini söyler ve adını sorar.',
    hareket: 'su tulumunu oyuncuya uzatır',
    yok: 'kendi adı, yemek, ders teklifi',
    options: ['Ona adımı söylerim.', 'Önce onun adını sorarım.', 'Suyu içip susarım.'],
  },
  12: {
    niyet: 'Kısa bir duraksamadan sonra adını söyler: yalnızca "Lyra". Soyadını, nereli olduğunu ve neden yalnız yaşadığını söylemez.',
    yok: 'yemek, ders teklifi, geçmişi',
    options: ['Goblinlerin onu neden kovaladığını sorarım.', 'Ona nasıl uyandığımı anlatırım.', 'Ateşe bakıp susarım.'],
  },
  13: {
    niyet: 'Yemesini söyler, üstünde durmaz. Yarın ne yapacağını sorar.',
    hareket: 'kuru etinin yarısını koparıp oyuncunun önüne koyar',
    yok: 'ders teklifi, partiye katılmak, geçmişi',
    options: ['Bu ormanda nasıl hayatta kalacağımı bilmediğimi söylerim.', 'Bir süre burada kalıp kalamayacağımı sorarım.', 'Yarın yola çıkacağımı söylerim.'],
  },
  14: {
    niyet: 'Borçlu kalmayı sevmediğini söyler ve kendince bir karşılık önerir: isterse ona iz okumayı gösterebilir. Kararı oyuncuya bırakır.',
    yok: 'öğretebileceklerinin listesi, partiye katılmak, geçmişi',
    options: [],
  },
  20: {
    niyet: 'Eli yayında, oyuncuyu olduğu yerde durdurur ve buraya nasıl geldiğini sorar.',
    yok: 'kendi adı, içeri davet, yemek, ders teklifi',
    options: ['Ellerimi gösterip zarar vermeyeceğimi söylerim.', 'İzleri takip ettiğimi söylerim.', 'Geri çekilip giderim.'],
  },
  21: {
    niyet: 'Yayını indirmez ama germez de. Oyuncunun ne istediğini sorar.',
    yok: 'kendi adı, içeri davet, yemek, ders teklifi',
    options: ['Yarasının nasıl olduğunu sorarım.', 'Yardıma ihtiyacım olduğunu söylerim.', 'Geri çekilip giderim.'],
  },
  22: {
    niyet: 'Yayını yavaşça indirir. Oturabileceğini ama gözünün üstünde olacağını söyler.',
    yok: 'yemek, ders teklifi, geçmişi',
    options: [],
  },
};

/** Onu bırakıp kaçan oyuncuya ilk sözü */
const REPROACH: Record<string, string> = {
  gordu: ' Onu tanır: goblinler sıkıştırdığında göz göze geldiklerini, arkasını dönüp gittiğini tek cümleyle yüzüne söyler.',
  yarim: ' Onu tanır: yardıma gelip dövüşün ortasında kaçtığını tek cümleyle yüzüne söyler.',
};

/** Oyuncunun sözünden sonra gelecek adım; aynı adım dönerse yeni bir konu açılmaz */
export function nextStep(step: TalkStep, h: Heard): TalkStep {
  switch (step) {
    case 0:
      return 1;
    case 1:
      return h.care ? 3 : 2;
    case 2:
      return 3;
    case 4:
      return 5;
    case 10:
      return h.asksName ? 12 : 11;
    case 11:
      return 12;
    case 12:
      return h.wantsLesson ? 14 : 13;
    case 13:
      return 14;
    case 20:
      return 21;
    case 21:
      return 22;
    default:
      return step;
  }
}

export const stepOptions = (step: TalkStep): string[] => BEATS[step].options ?? [];

export function lyraBeat(step: TalkStep, bond?: string): Beat {
  const b = BEATS[step];
  return step === 20 ? { ...b, niyet: `${b.niyet}${REPROACH[bond ?? ''] ?? ''}` } : b;
}

export const LYRA_VOICE =
  'temkinli, az konuşur, yarım ve kısa cümleler kurar, kuru bir mizahı var; "sen" diye konuşur, süslü ya da resmî değildir, minnetini uzun uzun anlatmaz';
export const LYRA_KNOWS =
  'goblinler sabahtan beri izini sürüyordu, üçünü indirdi, oku bitti; bu ormanı iyi tanır, sığınağında yalnız yaşar. Adı sorulur da sırası gelmediyse "sonra" der, uydurmaz. Yeşilkoru, ailesi ya da neden yalnız olduğu sorulursa konuyu kapatır, sebebini söylemez';
