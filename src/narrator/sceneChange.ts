import type { WorldEconomyState } from '../economySimulation';
import { WEATHER_META } from '../economySimulation';
import type { MergedMapZone } from '../cityPatch';
import { getGameCalendar } from '../gameTime';
import type { WorldHexEnvironment } from '../hexEnvironment';
import { hexKey, pixelToHex } from '../mapGrid';
import { isZoneKnown, type PlayerKnowledge } from '../playerKnowledge';
import type { Encounter } from './combat';
import { fold } from './narrationGuard';

/**
 * Yolda ne değişti: yürüyüş ve şehir içi gezinti anlatılırken yalnızca son anlatımdan beri değişen söylenir.
 *
 * Motor her anlatımdan sonra sahnenin bir izini saklar, bir sonrakinde farkı anlatıcıya verir.
 * İlk kez görülen yer uzunca anlatılır; değişen bir şey yoksa yürüyüş tek cümleyle geçer.
 */

export interface SceneMark {
  x: number;
  y: number;
  /** İçinde bulunulan yer (şehirdeki mekân ya da adı bilinen bölge); yoksa null */
  spot: { key: string; name: string } | null;
  ground: string;
  weather: string;
  phase: string;
  /** Çevrenin hissedilen özellikleri: koku, iz, ses, yanık arazi, duman… */
  senses: string[];
}

export function readSceneMark(
  k: PlayerKnowledge,
  economy: WorldEconomyState,
  env: WorldHexEnvironment,
  zones: MergedMapZone[],
  minutes: number,
  /** Şehirdeyken bulunulan mekân */
  place: { id: string; name: string } | null,
  /** Arazi örtüsü sözü ve çevrenin hissi (worldBrief ile aynı kaynak) */
  canopy: string,
  senses: string[]
): SceneMark {
  const hex = pixelToHex(k.x, k.y);
  const cell = hex ? env.cells.get(hexKey(hex.col, hex.row)) : undefined;
  const zone = zones.find((z) => z.id === k.currentZoneId);
  const inTown = k.currentSettlement && place;
  return {
    x: k.x,
    y: k.y,
    spot: inTown
      ? { key: `${k.currentSettlement}:${place.id}`, name: place.name }
      : zone && isZoneKnown(k, zone)
        ? { key: `bolge:${zone.id}`, name: zone.name }
        : null,
    // Şehrin içinde altıgenin arazisi ve doğa sesleri sahnenin parçası değildir
    ground: inTown ? '' : [cell?.terrainLabel.toLocaleLowerCase('tr'), canopy].filter(Boolean).join(', '),
    weather: WEATHER_META[economy.weather].label.toLocaleLowerCase('tr'),
    phase: getGameCalendar(minutes).phaseLabel.toLocaleLowerCase('tr'),
    senses: inTown ? [] : senses,
  };
}

/** Yön değişince aynı su sesi ya da duman yeni sayılmasın */
const senseKey = (s: string) => fold(s).replace(/^\S+ (yonunden|yanda) /, '');

/** Her mazgalda oynayan zemin ayrıntısı: tek başına anlatmaya değmez ("toprağın dokusu değişiyor") */
const DULL = /^(toprak|arazi neredeyse|zemin açık|otlar|bitki örtüsü|ağaçların dibinde)/;

export interface SceneChange {
  /** Oyuncu ilk kez geldiği bir yerde */
  isNew: boolean;
  changes: string[];
}

const MAX_CHANGES = 3;

/** Yer değiştiyse son anlatımdan beri değişenler; oyuncu yerinden kıpırdamadıysa null */
export function sceneChange(prev: SceneMark | null, now: SceneMark, seen: readonly string[]): SceneChange | null {
  if (!prev) return null;
  if (prev.spot?.key === now.spot?.key && Math.hypot(prev.x - now.x, prev.y - now.y) < 1) return null;
  const changes: string[] = [];
  if (now.spot && now.spot.key !== prev.spot?.key) changes.push(`yer: ${now.spot.name}`);
  if (now.ground && now.ground !== prev.ground) changes.push(`arazi: ${now.ground}`);
  if (now.weather !== prev.weather) changes.push(`hava: ${now.weather}`);
  if (now.phase !== prev.phase) changes.push(`vakit: ${now.phase}`);
  // Listenin sonundakiler (duman, yanık, tehlike, su) toprağın dokusundan daha dikkat çekicidir
  const had = new Set(prev.senses.map(senseKey));
  if (prev.ground) changes.push(...now.senses.filter((s) => !DULL.test(s) && !had.has(senseKey(s))).reverse());
  return { isNew: !!now.spot && !seen.includes(now.spot.key), changes: changes.slice(0, MAX_CHANGES) };
}

/** Yürüyüş notlarında anlatılacak bir olay yok mu (yol sakin geçti, durma nedeni sıradan) */
export function quietMove(notes: string[]): boolean {
  return (
    notes.length > 0 &&
    notes.every(
      (n) =>
        /^(Yolda başka kayda değer|Oyuncunun (yaptığı|sözü):)/.test(n) ||
        (/^MEKÂN: \d+ dakika yürüyüp/.test(n) && !n.includes('YANKESİCİ')) ||
        (/ yürüdün \(/.test(n) && !n.includes('. Yolda: ') && /(Hedefe vardın: [^.]*|süre doldu; durdun|yürüyüşün bitti|mola vermeden daha fazla gidemezsin|önünü zor görüyorsun)\.$/.test(n))
    )
  );
}

const QUIET_LINES = {
  orman: ['Ağaçlar aynı ağaçlar; yol olaysız geçti.', 'Ormanın içinde kimseye rastlamadan ilerledin.', 'Dalların arasından yürüdün; önüne yeni bir şey çıkmadı.', 'Bir süre yalnızca kendi adımlarını duydun.', 'Orman bitmek bilmiyor; çevrende değişen bir şey yok.'],
  acik: ['Yol olaysız geçti.', 'Kimseye rastlamadan ilerledin.', 'Ufukta yeni bir şey belirmedi.', 'Bir süre yalnızca kendi adımlarını duydun.', 'Önünde aynı arazi uzanıyor.'],
};

/** Çevre hiç değişmediyse yürüyüş modele sorulmadan tek cümleyle geçer; son kullanılan cümleler yinelenmez */
export function quietWalkLine(mark: SceneMark, recent: string[]): string {
  const pool = QUIET_LINES[/orman|ağaçlık/.test(mark.ground) ? 'orman' : 'acik'];
  const lastUse = (l: string) => recent.lastIndexOf(l);
  return [...pool].sort((a, b) => lastUse(a) - lastUse(b))[0];
}

export interface MoveNarration {
  note: string;
  /** Kesin sınır (cümle); olaylı yolculukta yoktur */
  max: number | null;
  /** Şemanın anlatıya koyduğu harf sınırı (küçük eylemlerde süse yer kalmasın) */
  chars?: number;
}

/** Bu yer değişikliği nasıl anlatılsın */
export function moveNarration(change: SceneChange, notes: string[], encounter: Encounter | null): MoveNarration {
  const events = !quietMove(notes) || !!encounter;
  const list = change.changes.map((c) => `- ${c}`).join('\n');
  const eventLine = events ? ' Also narrate the events in MOTOR NOTLARI; a person met for the first time gets 2–3 sentences on how they look and what they do.' : '';
  if (change.isNew) {
    return {
      note: `NEW PLACE: the player is here for the first time. Describe it in 4–5 sentences: what stands out, its people, sounds, smells.${eventLine}\nChanged since your last narration:\n${list}`,
      max: events ? null : 6,
    };
  }
  if (!change.changes.length) {
    return {
      note: `NOTHING CHANGED around the player since your last narration: same kind of ground, same weather. Pass the walk in ONE short sentence; do not describe streets, trees, light, smells or footsteps.${eventLine}`,
      max: events ? null : 1,
    };
  }
  return {
    note: `ON THE MOVE: the player already knows the rest. Narrate ONLY what changed, about one short sentence each; no description of streets, trees or paths that stayed the same.${eventLine}\nChanged since your last narration:\n${list}`,
    max: events ? null : change.changes.length + 1,
  };
}
