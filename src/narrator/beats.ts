import { isTalk, plain } from './intent';
import type { Reading } from './reading';

/**
 * Adım adım sahneler (ortak mekanik).
 *
 * Anlatıcı kendisine verilen her şeyi tek cevapta tüketir. Bu yüzden motor bir sahnenin sonucunu baştan vermez:
 * sahne küçük adımlara (vuruşlara) bölünür, her turda yalnızca o turun adımı gider, sonraki adım ancak oyuncu
 * karşılık verince açılır. Bir adımda kişi en çok iki kısa cümle söyler, sonra susup bekler.
 *
 * Yeni bir sahne yazan: BeatState'i kaydolan bir yere koyar, adımlarını Beat olarak yazar, tur başına bir kez
 * turnBeat çağırır ve beatIntent'in metnini KARARLAR satırına koyar. Kullananlar: openingQuest.ts (Lyra ile
 * tanışma), npcMind.ts (yardım teklif eden yabancı), party.ts (yoldaşların sırları ve kişisel işleri).
 */

export interface Beat {
  /** Bu turda yapacağı tek şey */
  niyet: string;
  /** Betimlemede mutlaka görünecek hareket (motorun verdiği şey anlatımda kaybolmasın) */
  hareket?: string;
  /** Bu turda ne söylenecek ne ima edilecek şeyler */
  yok?: string;
  /** Ekranda önerilen karşılıklar */
  options?: string[];
}

export interface BeatState<S extends number = number> {
  /** Adım; yoksa sahne bitmiştir */
  step?: S;
  /** Adımın niyeti: anlatılmadı · bu tur anlatılıyor · anlatıldı */
  cue?: 'yeni' | 'simdi' | 'eski';
  /** Bu tur oyuncunun sözüne karşılık mı veriyor, söz kaba mıydı */
  reply?: { moved: boolean; rude: boolean };
}

export function setBeat<S extends number>(s: BeatState<S>, step: S | undefined) {
  s.step = step;
  s.cue = 'yeni';
  s.reply = undefined;
}

export interface Heard {
  rude: boolean;
  /** Karşısındakinin yarası, hâli ya da korkusuyla ilgilendi */
  care: boolean;
  asksName: boolean;
  wantsLesson: boolean;
  /** Karşısındakini dinliyor ya da onunla konuşuyor (başka bir işe dönmedi) */
  attends: boolean;
  refuses: boolean;
}

export function hearPlayer(said: string, r: Reading | null): Heard {
  const s = plain(said);
  return {
    rude: !!r && (r.effect < 0 || r.tone === 'tehdit' || r.tone === 'sert'),
    care: /\b(yara|sar(ay|ar|may|ma)|iyi mi|destek|koluna|zarar ver|silahimi (indir|birak)|dinlen)/.test(s),
    asksName: /\b(adin|adini|ismin|ismini|kimsin|kim oldug)/.test(s),
    wantsLesson: /\b(ogret|ogren|hayatta kal)/.test(s),
    attends: isTalk(said, true) || /\b(dinl|bekl|otur|sus|basimi salla|yanina|saril|elini)/.test(s),
    refuses: r?.ask === 'ret' || /\b(hayir|olmaz|istemiyorum|istemem|simdi degil|sonra konus|konuyu degistir|bosver|vazgec)/.test(s),
  };
}

/**
 * Anlatıcıya sorulan her turda bir kez. Söz yoksa sahne ilerlemez; niyet yalnızca ilk kez anlatılır.
 * Oyuncu daha adımı duymadan konuştuysa önce o adım söylenir. Kaba söz sahneyi ilerletmez.
 */
export function turnBeat<S extends number>(s: BeatState<S>, h: Heard | null, next: (step: S, h: Heard) => S): void {
  if (!h) {
    s.reply = undefined;
    s.cue = s.cue === 'yeni' ? 'simdi' : 'eski';
    return;
  }
  const from = s.step!;
  const step = s.cue === 'yeni' || h.rude ? from : next(from, h);
  s.reply = { moved: step !== from || s.cue === 'yeni', rude: h.rude };
  s.step = step;
  s.cue = 'simdi';
}

/** Anlatıcıya giden tek adımlık niyet */
export function beatIntent(b: Beat, s: BeatState): string {
  const said = !!s.reply;
  const moved = s.reply ? s.reply.moved : s.cue !== 'eski';
  const first = said ? 'Önce oyuncunun az önce söylediğine ya da yaptığına kendi huyuyla karşılık verir (sorduysa cevaplar ya da geçiştirir). ' : '';
  const act = s.reply?.rude
    ? 'Söz ağrına gider: sertleşir, bir adım geri çekilir, tek kısa cümleyle karşılık verir. Yeni bir şey önermez.'
    : moved
      ? `${first}${first ? 'Sonra: ' : ''}${said ? 'önceki cevabındaki cümleleri yinelemeden, ' : ''}${b.niyet}${b.hareket ? ` HAREKETİ (betimlemede mutlaka yaz): ${b.hareket}.` : ''}`
      : said
        ? `${first}Yeni bir konu açmaz, daha önce söylediğini yinelemez.`
        : 'Bu tur konuşmak zorunda değil; en çok kısa bir söz.';
  return `${act} En çok iki kısa cümle konuşur, sonra susup oyuncuyu bekler.${b.yok ? ` HENÜZ YOK (ne söyler ne ima eder, anlatıda da geçmez): ${b.yok}.` : ''}`;
}

/** "Bir şey oldu; sonra şu oldu. Bir de bu." gibi bir metni tek tek anlatılacak parçalara böler */
export function partsOf(text: string): string[] {
  return text
    .split(/;\s+|(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ])/)
    .map((p) => p.replace(/^(sonra|sonunda|ama)\s+/i, '').replace(/\.$/, '').trim())
    .filter((p) => p.length > 3);
}

// ---------------------------------------------------------------------------
// Yoldaşın anlattığı bir şey: sır ya da kişisel iş

export interface Story extends BeatState {
  step: number;
  kind: 'sir' | 'is';
  /** İlk işaret: söylemeden önceki hareketi */
  sign: string;
  /** Tur başına bir parça */
  parts: string[];
  /** Sonunda oyuncudan bekledikleri: görüş · yanında durması (zar) · kararına söz */
  end: 'gorus' | 'destek' | 'karar';
  /** Açtığı iş ("destek"): ne yapılacağı */
  ask?: string;
  at: number;
  /** Son cevaptan sonra olan (motor); bir tur anlatılır ve sahne kapanır */
  close?: string;
}

const END: Record<Story['end'], Beat> = {
  gorus: {
    niyet: 'Anlattığına kendisi de şaşırmış gibidir; oyuncunun yüzüne bakar, ne düşündüğünü sorar.',
    options: ['Anlattığı için teşekkür ederim.', 'Ne düşündüğümü açıkça söylerim.', 'Bir şey demeden yanında otururum.'],
  },
  destek: {
    niyet: 'Bunun şimdi yapılıp yapılmayacağını oyuncuya sorar.',
    yok: 'işin nasıl sonuçlandığı',
    options: ['Tamam, şimdi yapalım derim.', 'Şimdi değil, sonra yaparız derim.'],
  },
  karar: {
    niyet: 'Kararını veremiyor; oyuncuya kendisi olsa ne yapacağını sorar.',
    yok: 'verdiği karar',
    options: ['Ne yapması gerektiğini düşündüğümü söylerim.', 'Hangi yolu seçerse yanında olacağımı söylerim.', 'Kararın yalnızca ona ait olduğunu söylerim.'],
  },
};

export function storyBeat(s: Story): Beat {
  if (s.step === 0) {
    return {
      niyet: 'Aklında bir şey olduğu belli ama anlatmaz; sorulursa bir an duraksar. En çok yarım bir cümle kurar.',
      hareket: s.sign,
      yok: 'ne düşündüğü, geçmişinden herhangi bir ayrıntı',
      options: ['Aklından ne geçtiğini sorarım.', 'Üstüne gitmem, yanında otururum.', 'Konuyu değiştiririm.'],
    };
  }
  if (s.step > s.parts.length) return s.ask ? { ...END[s.end], niyet: `Konuyu açar: ${s.ask} ${END[s.end].niyet}` } : END[s.end];
  const more = s.step < s.parts.length;
  return {
    niyet: `Kendi başından geçeni BEN diliyle ("ben", "benim", "biz") anlatır. Anlatacağı tek şey, dışarıdan bakan birinin notuyla: [${s.parts[s.step - 1]}]. Notu aynen okumaz; kendinden "o" diye söz etmez.${more ? ' Sonra sözü yarım kalmış gibi susar.' : ''}`,
    yok: `${more ? 'devamı olan kısım, ' : ''}burada yazmayan hiçbir ad, olay ya da ayrıntı`,
    options: ['Sözünü kesmeden dinlerim.', 'Sonra ne olduğunu sorarım.', 'Konuyu değiştiririm.'],
  };
}

/** Bütün parçalar anlatıldı mı (öğrenilen şey ancak o zaman bilinir) */
export const storyTold = (s: Story) => s.step >= s.parts.length;
