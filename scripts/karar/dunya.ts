/**
 * Karar denemeleri için ekransız dünya: oyunun kendi modülleriyle bir sahne kurar.
 * Kayıt dosyası verilirse o kayıttan, verilmezse yeni bir dünyadan başlar.
 */
import { readFileSync } from 'node:fs';
import { createInitialWorldEconomy } from '../../src/economySimulation';
import { getMergedCityZone, getMergedRegionZone } from '../../src/cityPatch';
import { NAMED_REGIONS, WALLED_CITIES } from '../../src/worldData';
import { createPlayerKnowledge, getZoneCenter, meetPerson } from '../../src/playerKnowledge';
import { buildWorldHexEnvironment } from '../../src/hexEnvironment';
import { INITIAL_GAME_MINUTES } from '../../src/gameTime';
import { createStartingCharacter } from '../../src/narrator/character';
import { clearEncounter, forceEncounter, getEncounter } from '../../src/narrator/actions';
import { getParty, setParty } from '../../src/narrator/party';
import { setMinds } from '../../src/narrator/npcMind';
import { getLastTalk, setLastTalk, setPlaceState } from '../../src/narrator/town';
import { buildPlayerBrief } from '../../src/narrator/worldBrief';

export const zones = [...WALLED_CITIES.map(getMergedCityZone), ...NAMED_REGIONS.map(getMergedRegionZone)];
const env = buildWorldHexEnvironment(null, zones);

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Dunya {
  k: any;
  economy: any;
  character: any;
  minutes: number;
  history: { role: 'user' | 'assistant'; content: string }[];
  summary: string;
}

export function yeniDunya(): Dunya {
  const economy = createInitialWorldEconomy();
  setParty(null);
  setMinds({});
  setLastTalk({});
  clearEncounter();
  return { k: createPlayerKnowledge(zones, economy), economy, character: createStartingCharacter(), minutes: INITIAL_GAME_MINUTES + 600, history: [], summary: '' };
}

export function kayittan(yol: string): Dunya {
  const d = JSON.parse(readFileSync(yol, 'utf8').split('\n')[1]);
  const set = (v: unknown) => new Set(Array.isArray(v) ? v : []);
  const k = { ...yeniDunya().k, ...d.knowledge };
  for (const [a, v] of Object.entries(yeniDunya().k)) if (v instanceof Set) k[a] = set(d.knowledge[a]);
  setParty(d.party);
  setMinds(d.minds ?? {});
  if (d.encounter) forceEncounter(d.encounter);
  else clearEncounter();
  setLastTalk(d.lastTalk ?? {});
  return { k, economy: d.economy, character: d.character, minutes: d.minutes, history: d.session?.history ?? [], summary: d.session?.summary ?? '' };
}

/** Yoldaş adayını oyuncunun yanına, yola koyar */
export function yolda(w: Dunya, id: string, o: { guven?: number; tanis?: boolean } = {}) {
  const c = getParty().companions[id];
  c.status = 'aday';
  c.roadSpot = { x: w.k.x, y: w.k.y, until: w.minutes + 600 };
  c.lastTalkAt = w.minutes;
  if (o.guven != null) c.trust = o.guven;
  if (o.tanis !== false) meetPerson(w.k, id);
  return c;
}

/** Oyuncuyu bir yerleşimin mekânına koyar */
export function sehirde(w: Dunya, sid: string, lm: string, konusulan: string[] = []) {
  const z = zones.find((x: any) => x.city?.id === sid)!;
  const c = getZoneCenter(z);
  w.k.x = c.x;
  w.k.y = c.y;
  w.k.currentSettlement = sid;
  w.k.visitedSettlements.add(sid);
  setPlaceState({ sid, id: lm } as any);
  setLastTalk({ ...getLastTalk(), ...Object.fromEntries(konusulan.map((id) => [id, w.minutes])) });
  for (const id of konusulan) meetPerson(w.k, id);
}

export const zihinCtx = (w: Dunya) => ({ k: w.k, economy: w.economy, zones, character: w.character, minutes: w.minutes });

export function durum(w: Dunya): string {
  return buildPlayerBrief({ k: w.k, economy: w.economy, env, zones, character: w.character, minutes: w.minutes, encounter: getEncounter() } as any);
}
