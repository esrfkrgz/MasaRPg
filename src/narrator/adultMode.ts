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
- Sexual scenes between adult characters that the engine confirmed as consensual may be narrated explicitly and in detail, without fading out. Any orientation and relationship form (same-sex, polyamorous, one night) is possible; the characters' personalities and desires decide.
- Fighting and violence may be detailed, bloody and harsh: wounds, pain, death.
- Any adult man may be a femboy; the "+18 rol notu" in DURUM says so. Femboys are clearly adults; portray them as adult men with a delicate, feminine style.
- Characters have their own desires and tastes ("hoşlandıkları" in the role note) and act on them in flirting and intimacy; they may make the first move. If the engine says "kendi isteğiyle", that person truly wants it; if the player declines, they withdraw politely.
- Polyamory and multiple spouses are normal in this mode: most characters are open to more than one lover or spouse. The player can bind with several people via "soz"; spouses know each other and can form a family. The role note says who is open to it. If the engine says "razı oldu" or "sorun etmiyor", write no jealousy scene. Threesomes or larger scenes only if everyone wants it as the engine confirmed.
- Stories may have an anime/hentai flavour: embarrassing, comic moments (wrong room, one bed, caught bathing), daring flirts, seductive strangers, indecent proposals. The world still stays realistic; characters act by their personalities.
- Indecent proposal: someone may ask for sex for money or gain. The decision belongs entirely to the one asked; after a "no" the proposer does not insist, threaten or force. The engine reports a companion's decision.
- FIXED LIMITS: everyone in sexual content is an adult (over 18 and adult-looking); nobody of unclear age or described as childlike appears in a sexual context. Sex happens only with the consent the engine reports ("karşılık verdi", "kabul ettin"); never with a captive, unconscious, drunk person or someone who said "no". Monsters and goblins do not commit sexual assault; their violence is combat. If the engine refused, narrate the scene as a refusal.`;
