import { useSyncExternalStore } from 'react';


let on = false;
const listeners = new Set<() => void>();

export function isAdultMode(): boolean {
  return on;
}

export function setAdultMode(v: boolean) {
  if (on === v) return;
  on = v;
  listeners.forEach((l) => l());
}

export function useAdultMode(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on
  );
}

const ISLAND = { x: 2225, y: 182, r: 62 };
const NEEDED = 4;
const WINDOW_MS = 4000;
let clicks: number[] = [];

export function secretIslandClick(x: number, y: number, now = Date.now()): boolean {
  if (Math.hypot(x - ISLAND.x, y - ISLAND.y) > ISLAND.r) {
    clicks = [];
    return false;
  }
  clicks = clicks.filter((t) => now - t < WINDOW_MS);
  clicks.push(now);
  if (clicks.length >= NEEDED && !on) {
    clicks = [];
    setAdultMode(true);
    return true;
  }
  return false;
}

/** Anlatıcıya eklenen kurallar (yalnızca mod açıkken) */
export const ADULT_PROMPT = `+18 MODE ON (the player enabled adult content themselves)
- Explicit sexual narration belongs ONLY to a turn whose system note says "OPEN SCENE"; there it is open and detailed, never faded. In every other turn stay at flirting, tension and kisses, and start nothing sexual yourself: when the player wants more, return the "yaklas" yakinlik action (or "teklif") and let the engine open the scene. Any orientation and relationship form (same-sex, polyamorous, one night) is possible; the characters' personalities and desires decide.
- FIXED, nothing lifts these: sexual content only between clearly adult people who are free, sober and willing. Never with or around anyone underage or portrayed as such. Never under threat, captivity, servitude, debt or blackmail: robbery, hostage and forced-service scenes stay non-sexual, with no flirting, leering or sexual threats.
- Fighting and violence may be detailed, bloody and harsh: wounds, pain, death.
- Any adult man may be a femboy; the "+18 rol notu" in DURUM says so. Femboys are clearly adults; portray them as adult men with a delicate, feminine style.
- Characters have their own desires and tastes ("hoşlandıkları" in the role note) and act on them in flirting and intimacy; they may make the first move. If the engine says "kendi isteğiyle", that person truly wants it; if the player declines, they withdraw politely.
- Polyamory and multiple spouses are normal in this mode: most characters are open to more than one lover or spouse. The player can bind with several people via "soz"; spouses know each other and can form a family. The role note says who is open to it. If the engine says "razı oldu" or "sorun etmiyor", write no jealousy scene. Threesomes or larger scenes only if everyone wants it as the engine confirmed.
- Stories may have an anime/hentai flavour: embarrassing, comic moments (wrong room, one bed, caught bathing), daring flirts, seductive strangers, indecent proposals. The world still stays realistic; characters act by their personalities.`;
