import type { WorldEconomyState } from '../economySimulation';
import type { PlayerKnowledge } from '../playerKnowledge';
import type { NarratorAction } from './actions';
import { hearPlayer, setBeat, turnBeat, type Beat, type BeatState } from './beats';
import type { PlayerCharacter } from './character';
import { plain } from './intent';
import { shelterTeacher } from './openingQuest';
import { members } from './party';
import type { Reading } from './reading';
import { SKILLS, type SkillId } from './skills';
import { getLastTalk, getPlace } from './town';

/**
 * Karşılıklı işler: ders almak, bir işi konuşup anlaşmak, biten işi teslim etmek (beats.ts adımlarıyla).
 *
 * Her adımın bir nedeni ve sonucu vardır:
 *   iş     : ne gerekiyor ve neden → şartlar (pazarlık edilebilir) → anlaşma
 *   teslim : nasıl gittiği sorulur → işin temizliğine göre tepki ve ödeme
 *   zor    : darlığın fark edilir → karşılıksız yardım ya da şart söylenir → borç, iş, pazarlık ya da ret
 *   ders   : düzeyin yoklanır → gösterilir → sen denersin (zar) → olmadıysa düzeltilir, bir daha denersin
 * Kuralları ve parayı quests.ts ile learning.ts işler; burada yalnızca konuşmanın sırası durur.
 */

export interface Deal extends BeatState {
  /** zor: karşısındaki oyuncunun darlığını gördü (plight.ts) */
  kind: 'is' | 'teslim' | 'ders' | 'zor';
  step: number;
  /** Karşısındaki ve bulunduğu mekân (yoldaşta mekân yok) */
  who: string;
  name: string;
  place?: string;
  at: number;
  /** Adımın metinleri: motorun bildiği gerçekler */
  need?: string;
  terms?: string;
  questId?: number;
  haggled?: boolean;
  skill?: SkillId;
  level?: string;
  price?: string;
  tries?: number;
  /** zor: hangi darlık, nasıl karşıladığı, istediği para / iş ve süresi */
  need_?: import('../leverage').NeedId;
  way?: import('../leverage').Response;
  amount?: number;
  hours?: number;
  days?: number;
  /** Bitti: bir tur anlatılır ve kapanır */
  close?: string;
}

const STALE = 3 * 60;

const placeKey = (k: PlayerKnowledge) => (k.currentSettlement ? `${k.currentSettlement}/${getPlace(k) ?? ''}` : '');

export function openDeal(c: PlayerCharacter, k: PlayerKnowledge, d: Omit<Deal, 'at' | 'place' | 'step'> & { step?: number; companion?: boolean }, now: number) {
  const { companion, step = 0, ...rest } = d;
  c.deal = { ...rest, step, at: now, place: companion ? undefined : placeKey(k) };
  setBeat(c.deal, step);
  if (!companion) getLastTalk()[d.who] = now;
}

/** Süren konuşma; kişi yanında değilse ya da araya çok zaman girdiyse kapanır */
export function dealNow(c: PlayerCharacter, k: PlayerKnowledge, now: number): Deal | null {
  const d = c.deal;
  if (!d) return null;
  const here = d.place != null ? d.place === placeKey(k) : members().some((m) => m.id === d.who && !m.downed) || shelterTeacher(k, c)?.id === d.who;
  if (here && now - d.at <= STALE) return d;
  c.deal = undefined;
  return null;
}

export function dealBeat(d: Deal): Beat {
  if (d.kind === 'teslim') {
    return {
      niyet: 'İşin bittiğini duyunca nasıl gittiğini sorar; anlatmanı bekler.',
      yok: 'ödeme, teşekkür, sonuç',
      options: ['İşin nasıl gittiğini anlatırım.', 'Kısaca bittiğini söyler, karşılığını isterim.'],
    };
  }
  if (d.kind === 'zor') {
    // Karşılık yalnızca para ya da iştir; başka bir ima anlatıya da girmez
    const never = 'para ve iş dışında herhangi bir karşılık, bedensel ya da romantik ima, tehdit';
    if (d.step === 0) return { niyet: d.need!, yok: `vereceği şey, şartı, ücret, ${never}`, options: ['Dürüstçe zor durumda olduğumu söylerim.', 'Halimi belli etmem, iyi olduğumu söylerim.'] };
    return d.way === 'karsiliksiz'
      ? { niyet: `Teklifini açıkça söyler: [${d.terms}]. Kabul edip etmediğini sorar.`, yok: `oyuncunun kabul ettiği, ${never}`, options: ['Teşekkür edip kabul ederim.', 'Sadaka istemem, vazgeçtim derim.'] }
      : {
          niyet: `Şartını açıkça söyler: [${d.terms}]. Sonra ne diyeceğini sorar.`,
          yok: `anlaşmanın olduğu, ${never}`,
          options: ['Borcu kabul ediyorum.', 'Karşılığını çalışarak öderim.', ...(d.haggled ? [] : ['Şartları hafifletmesini isterim.']), 'Vazgeçtim, istemiyorum.'],
        };
  }
  if (d.kind === 'is') {
    return d.step === 0
      ? { niyet: `Yalnızca ne gerektiğini ve bunun onun için neden önemli olduğunu kendi sözleriyle söyler: [${d.need}].`, yok: 'ücret, süre, şartlar, anlaşma', options: ['Şartlarını sorarım.', 'Bu iş bana göre değil.'] }
      : {
          niyet: `Şartları açıkça söyler: [${d.terms}]. Sonra kabul edip etmediğini sorar.`,
          yok: 'anlaşmanın olduğu, işin yapıldığı',
          options: ['Kabul ediyorum.', ...(d.haggled ? [] : ['Daha iyi bir ücret isterim.']), 'Vazgeçtim, bu işi almıyorum.'],
        };
  }
  const label = SKILLS[d.skill!].label;
  if (d.step === 0) {
    return {
      niyet: `${d.price ? `Önce ücretini açıkça söyler: bir ders ${d.price}, denemeye geçince alır. Sonra düzeyini` : 'Derse başlamadan düzeyini'} yoklar: ${label} konusunda şimdiye dek ne yaptığını sorar.`,
      yok: 'gösterdiği hareket, dersin sonucu',
      options: ['Ne bildiğimi kısaca anlatırım.', 'Hiç bilmediğimi söylerim.', 'Dersten vazgeçtiğimi söylerim.'],
    };
  }
  if (d.step === 1) {
    return {
      niyet: `Düzeyine (${d.level}) uygun tek bir şey gösterir (${label}: ${SKILLS[d.skill!].hint}), neden öyle yapıldığını bir cümleyle söyler, sonra senin denemeni ister.`,
      hareket: 'gösterdiği şeyi önce kendisi yavaşça yapar',
      yok: 'senin denemen, sonucu, dersin bittiği',
      // Ücret denemeyle alınır; oyuncu bunu seçerken görür
      options: [d.price ? `Gösterdiğini denerim (ders ${d.price}).` : 'Gösterdiğini denerim.', 'Neden öyle yaptığını sorarım.'],
    };
  }
  return {
    niyet: 'Denemende neyi yanlış yaptığını tek cümleyle söyler, doğrusunu gösterir ve bir daha denemeni ister.',
    yok: 'ikinci denemen, dersin bittiği',
    options: ['Düzeltip bir daha denerim.', 'Nerede hata yaptığımı sorarım.'],
  };
}

/** Oyuncunun sözüne göre motorun yapacağı (anlaşma, pazarlık, teslim); metin kapanışta ya da yeni şartlarda söylenir */
export interface DealHooks {
  accept: (d: Deal) => string;
  haggle: (d: Deal) => string;
  deliver: (d: Deal) => string;
  plight: (d: Deal, choice: 'kabul' | 'is' | 'pazarlik' | 'ret') => string;
}

/** Anlatım turu başına bir kez. Bu tur konuşma sürüyorsa true */
export function dealTurn(c: PlayerCharacter, d: Deal, r: Reading | null, said: string, now: number, hooks: DealHooks): boolean {
  if (d.close != null && d.cue !== 'yeni') {
    c.deal = undefined;
    return false;
  }
  const own = dealBeat(d).options?.includes(said) ?? false;
  const h = said ? hearPlayer(said, r) : null;
  if (d.close != null || !h || (!own && !h.attends && !h.rude)) {
    turnBeat(d, null, (x) => x);
    return true;
  }
  d.at = now;
  const s = plain(said);
  const heard = d.cue !== 'yeni';
  if (!h.rude && heard) {
    if (d.kind === 'zor') {
      if (d.step === 0 && /\b(iyiyim|iyi oldugum|belli etme|bir seyim yok)/.test(s)) return finish(d, 'İnanmış gibi yapar ya da omuz silker; üstelemez.');
      if (h.refuses || /vazgec/.test(s)) return finish(d, hooks.plight(d, 'ret'));
      if (d.step === 1) {
        if (d.way !== 'karsiliksiz' && /\b(calis|is gor|isle ode)/.test(s)) return finish(d, hooks.plight(d, 'is'));
        if (!d.haggled && /\b(hafiflet|indir|pazarlik|az\b|cok fazla|dusur)/.test(s)) {
          d.terms = hooks.plight(d, 'pazarlik');
          d.haggled = true;
          d.reply = { moved: true, rude: false };
          d.cue = 'simdi';
          return true;
        }
        if (r?.ask === 'kabul' || /\b(kabul|anlast|tamam|olur|tesekkur)/.test(s)) return finish(d, hooks.plight(d, 'kabul'));
      }
    }
    if (h.refuses || /vazgec/.test(s)) return finish(d, 'Üstelemez; kısa bir sözle konuyu kapatır.');
    if (d.kind === 'teslim') return finish(d, hooks.deliver(d));
    if (d.kind === 'is' && d.step === 1) {
      const bargains = !d.haggled && /\b(ucret|odul|karsilig|para|fazla|pazarlik|az\b|artir|yukselt)/.test(s);
      if (bargains) {
        const t = hooks.haggle(d);
        d.haggled = true;
        d.reply = { moved: true, rude: false };
        d.cue = 'simdi';
        d.close = undefined;
        d.terms = t;
        return true;
      }
      if (r?.ask === 'kabul' || /\b(kabul|anlast|tamam|olur|yapar|hallede|ustlen)/.test(s)) return finish(d, hooks.accept(d));
    }
  }
  // Ders: gösterilenden sonrası oyuncunun denemesiyle ilerler (dealAction), sözle değil
  turnBeat(d, h, (x) => (x === 0 ? 1 : x));
  return true;
}

function finish(d: Deal, text: string): true {
  d.close = text;
  d.cue = 'simdi';
  d.reply = { moved: true, rude: false };
  return true;
}

/** Bir eylemin sonucu olarak biten konuşma: bir sonraki anlatımda söylenir */
export function closeDeal(d: Deal, text: string) {
  d.close = text;
  d.cue = 'yeni';
  d.reply = undefined;
}

/** Yazılan, dersteki deneme mi (modele sorulmaz; zarı motor atar) */
export function dealAction(text: string, d: Deal | null): NarratorAction | null {
  if (!d || d.kind !== 'ders' || d.close != null || d.step < 1 || d.cue === 'yeni') return null;
  const s = plain(text);
  if (/\?|\b(istemiyorum|vazgec|deneme(m|yecegim|den)\b)/.test(s) || !/\b(dene|deniyor|tekrarl|uygul|aynisini yap)/.test(s)) return null;
  d.reply = undefined;
  return { tur: 'ogren', kisi: d.who, beceri: d.skill, izle: false };
}

/** Bu tur oyuncunun sözü konuşmada işlendi: anlatıcının aynı söz için önerdiği iş ya da ders eylemi yok sayılır */
export const dealSpoke = (c: PlayerCharacter) => !!c.deal?.reply;
