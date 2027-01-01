import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import type { PlayerKnowledge } from '../playerKnowledge';
import { escortSid } from './acquaintance';
import type { PlayerCharacter } from './character';
import type { Encounter } from './combat';
import { isStealth, trails } from './trails';

/**
 * Sahne: karşılaşma çıkarmadan, bir varlık karar vermeden ve anlatıcıya yazmadan önce
 * bütün olarak bakılan durum. Yeni bir durum (ör. salgın karantinası) eklenecekse buraya
 * eklenir; karşılaşmalar, kararlar ve anlatıcı aynı yerden okur.
 */
export interface Scene {
  /** Oyuncunun başında duran görevliler (götüren korucular ya da durdurmuş bir devriye) */
  guard: SettlementId | null;
  /** Görevliler onu bir yere götürüyor */
  escorted: boolean;
  /** Serbestçe dolaşamıyor: sorguda, hücrede ya da goblinlerin elinde */
  confined: 'sorgu' | 'hapis' | 'esir' | null;
  /** Karşısında düşman var */
  hostile: boolean;
  /** Gizli ilerliyor */
  hidden: boolean;
  /** Peşinde olduğunu bildiği biri yakında */
  pursued: boolean;
  /** Yarası var ve hareketini etkiliyor */
  hurt: boolean;
  /** Ağır yaralı görünüyor */
  wounded: boolean;
  night: boolean;
  inTown: boolean;
}

export interface SceneInput {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
}

export function readScene(i: SceneInput, enc: Pick<Encounter, 'kind' | 'hostile' | 'patrolSid'> | null | undefined): Scene {
  const escort = escortSid(i.economy);
  const stage = i.economy.custody?.stage;
  const patrol = enc?.kind === 'patrol' && !enc.hostile ? ((enc.patrolSid as SettlementId | undefined) ?? null) : null;
  return {
    guard: escort ?? patrol,
    escorted: escort != null,
    confined: i.character.captive ? 'esir' : stage === 'sorgu' || stage === 'hapis' ? stage : null,
    hostile: !!enc?.hostile,
    hidden: isStealth(i.character),
    pursued: trails(i.character).pursuits.some((p) => p.known && p.distKm <= 2),
    hurt: i.character.hp < i.character.maxHp * 0.7,
    wounded: i.character.hp < i.character.maxHp * 0.4,
    night: getGameCalendar(i.minutes).phase === 'night',
    inTown: !!i.k.currentSettlement,
  };
}

/** Kararların yeniden verilmesini gerektiren değişiklikler */
export function sceneKey(s: Scene): string {
  return `${s.guard ?? ''}${s.hostile ? '!' : ''}`;
}

/** Yeni bir yabancı sahneye girip oyuncuyla konuşabilir mi */
export function strangerMayStop(s: Scene): boolean {
  return !s.guard && !s.confined && !s.hostile;
}

/** Partinin kendi arasındaki olaylar (sohbet, hediye, tartışma) şu an olabilir mi */
export function partyMayChat(s: Scene): boolean {
  return !s.confined && !s.hostile;
}

/** Anlatıcıya: sahnedeki herkesin gördüğü ve göz ardı edemeyeceği durum (olağan durumda satır yok) */
export function describeScene(s: Scene): string[] {
  const p: string[] = [];
  if (s.hostile) p.push('düşman karşında; kimse sakin sakin sohbet etmez, soru sormaz');
  if (s.escorted) p.push('oyuncu korucuların elinde; onunla ilgilenen zaten onlar');
  else if (s.guard) p.push('oyuncuyu bir devriye durdurmuş; başkaları araya girmez');
  if (s.pursued && !s.guard && !s.hostile) p.push('oyuncunun peşinde birileri var ve yakınlar; acelesi ve arkasını kollaması belli oluyor, uzun sohbete vakit yok');
  if (s.wounded) p.push('oyuncunun ağır yaralı olduğu ilk bakışta belli; acısı her hareketinde görünür, hızlı ya da çevik davranamaz');
  else if (s.hurt) p.push('oyuncu yaralı; hareket ederken canı yanar, çevik ya da zahmetsiz davranamaz');
  if (s.night && !s.confined) {
    p.push(
      s.inTown
        ? 'gece: sokaklar boş, tezgâhlar toplanmış; han ve nöbetçiler dışında herkes evinde, kapısı çalınan uykulu ve şaşkın konuşur'
        : 'gece: karanlıkta yüzler seçilmez, yolda rastlanan herkes tetiktedir'
    );
  }
  return p.length ? [`SAHNENİN BÜTÜNÜ (herkes bunu görür ve buna göre davranır): ${p.join('; ')}.`] : [];
}
