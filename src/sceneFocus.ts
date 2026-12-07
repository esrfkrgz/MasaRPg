import { useSyncExternalStore } from 'react';
import type { Race } from './settlements/types';

/**
 * Sahnedeki konuşma: oyuncunun şu an konuştuğu kişi.
 * Anlatıcı bir "konus / davet / yoldas / yaklas" eylemi bildirdiğinde App bunu doldurur;
 * oyuncu mekân değiştirince, yürüyüşe çıkınca ya da düşman karşılaşması başlayınca boşalır.
 * Portre görünümü (ScenePortraits) buradan okur.
 */
export interface SceneSpeaker {
  /** Portre anahtarı (sakin kimliği ya da yoldaş kimliği) */
  portraitId: string;
  /** Tanışma kontrolü için kimlik */
  knowId: string;
  name: string;
  subtitle?: string;
  race?: Race;
  info?: string;
  /** Konuşmanın başladığı oyun dakikası */
  at: number;
}

let speaker: SceneSpeaker | null = null;
let version = 0;
const listeners = new Set<() => void>();

function notify() {
  version++;
  listeners.forEach((l) => l());
}

export function setSceneSpeaker(s: SceneSpeaker | null) {
  if (!s && !speaker) return;
  speaker = s;
  notify();
}

export function getSceneSpeaker(): SceneSpeaker | null {
  return speaker;
}

export function useSceneVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version
  );
}

/** Oyundaki ırk adını portre siluetinin ırkına çevirir */
export function portraitRace(race?: string): Race {
  if (race === 'elf') return 'elf';
  if (race === 'hayvan-kin' || race === 'hayvan-soylu') return 'hayvan-soylu';
  return 'insan';
}
