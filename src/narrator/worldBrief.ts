import type { MergedMapZone } from '../cityPatch';
import { WEATHER_META, type WorldEconomyState } from '../economySimulation';
import { getGameCalendar } from '../gameTime';
import type { WorldHexEnvironment } from '../hexEnvironment';
import { GRID_COLS, GRID_ROWS, HEX_WIDTH, KM_PER_PX, hexKey, hexToCenter, pixelToHex } from '../mapGrid';
import { SIGHT_PX, isZoneKnown, getZoneCenter, travelMinutesLeft, type PlayerKnowledge } from '../playerKnowledge';
import { describeCharacter, type PlayerCharacter } from './character';
import { describeEncounter, patrolProfile, type Encounter } from './combat';
import { describeTown } from './town';
import { describeMarket } from './trade';
import { describeParty, describeSceneRelations } from './party';
import { describeBoard, describePlayerQuests } from './quests';
import { describeGuild } from './guildPlayer';
import { describeProperty } from './property';
import { describeProgress } from './progressStep';

/**
 * Anlatıcıya giden durum özeti.
 *
 * Kural: buraya yalnızca oyuncunun karakterinin şu an görebildiği, duyabildiği ya da
 * önceden bildiği şeyler girer. Simülasyonun geri kalanı (uzak kamplar, başka şehirlerdeki
 * olaylar, kişilerin gizli durumu) anlatıcıya hiç gösterilmez.
 */

const DIRS = ['doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı', 'kuzey', 'kuzeydoğu'];

export function directionLabel(dx: number, dy: number): string {
  // Ekranda y aşağı doğru artar: +y = güney
  const a = Math.atan2(dy, dx);
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return DIRS[i];
}

function km(px: number): number {
  return px * KM_PER_PX;
}

function fmtKm(v: number): string {
  if (v < 1) return `${Math.round(v * 10) * 100} m`;
  return `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')} km`;
}

function countWords(n: number): string {
  if (n <= 1) return 'tek';
  if (n <= 3) return 'birkaç';
  if (n <= 8) return 'küçük bir grup';
  return 'kalabalık bir grup';
}

function canopyLabel(cover: number): string {
  if (cover >= 85) return 'çok sık orman, görüş birkaç yüz metre';
  if (cover >= 60) return 'sık ağaçlık';
  if (cover >= 30) return 'seyrek ağaçlık';
  if (cover >= 10) return 'tek tük ağaç';
  return 'açık arazi';
}

export interface BriefInput {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  env: WorldHexEnvironment;
  zones: MergedMapZone[];
  character: PlayerCharacter;
  minutes: number;
  encounter?: Encounter | null;
}

export function buildPlayerBrief({ k, economy, env, zones, character, minutes, encounter }: BriefInput): string {
  const lines: string[] = [];
  const cal = getGameCalendar(minutes);
  const weather = WEATHER_META[economy.weather];
  lines.push('Ortak Dil: herkes konuşur, goblinler kırık dökük.');
  lines.push(`ZAMAN: ${cal.year}. Yıl, ${cal.day}. Gün, saat ${cal.formattedTime} (${cal.phaseLabel.toLocaleLowerCase('tr')}), ${cal.seasonLabel.toLocaleLowerCase('tr')}.`);
  lines.push(`HAVA: ${weather.label}.`);

  // Konum
  const hex = pixelToHex(k.x, k.y);
  const cell = hex ? env.cells.get(hexKey(hex.col, hex.row)) : undefined;
  const zone = zones.find((z) => z.id === k.currentZoneId) ?? null;
  const where: string[] = [];
  if (zone && isZoneKnown(k, zone)) where.push(zone.name);
  if (cell) {
    where.push(cell.terrainLabel.toLocaleLowerCase('tr'));
    if (cell.terrain === 'forest' || cell.forestCover >= 10) where.push(canopyLabel(cell.forestCover));
    where.push(`rakım yaklaşık ${Math.round(cell.elevationM / 10) * 10} m`);
  }
  lines.push(`KONUM: ${where.join(', ') || 'bilinmeyen bir yer'}.`);

  // Görüş alanındaki arazi (sık ormanda görüş kısalır)
  const dense = (cell?.forestCover ?? 0) >= 60;
  const sightPx = dense ? HEX_WIDTH * 1.2 : SIGHT_PX;
  if (hex) {
    const nearestByTerrain = new Map<string, { d: number; dx: number; dy: number; label: string }>();
    const span = Math.ceil(sightPx / HEX_WIDTH) + 1;
    for (let row = Math.max(0, hex.row - span - 1); row <= Math.min(GRID_ROWS - 1, hex.row + span + 1); row++) {
      for (let col = Math.max(0, hex.col - span - 1); col <= Math.min(GRID_COLS - 1, hex.col + span + 1); col++) {
        const c = env.cells.get(hexKey(col, row));
        if (!c || c.terrain === cell?.terrain) continue;
        const p = hexToCenter(col, row);
        const d = Math.hypot(p.x - k.x, p.y - k.y);
        if (d > sightPx) continue;
        const prev = nearestByTerrain.get(c.terrain);
        if (!prev || d < prev.d) nearestByTerrain.set(c.terrain, { d, dx: p.x - k.x, dy: p.y - k.y, label: c.terrainLabel });
      }
    }
    if (nearestByTerrain.size) {
      const parts = [...nearestByTerrain.values()]
        .sort((a, b) => a.d - b.d)
        .slice(0, 5)
        .map((v) => `${v.label.toLocaleLowerCase('tr')} (${directionLabel(v.dx, v.dy)}, ~${fmtKm(km(v.d))})`);
      lines.push(`ÇEVREDE GÖRÜLEN ARAZİ: ${parts.join('; ')}.`);
    } else {
      lines.push(`ÇEVREDE GÖRÜLEN ARAZİ: her yön aynı (${dense ? 'ağaçlar görüşü kapatıyor' : 'düz ve açık'}).`);
    }
  }

  // Görülen canlılar
  const wildSight = dense ? 1.0 / KM_PER_PX : sightPx * 0.6;
  const animals = economy.wildlifeGroups
    .map((g) => ({ g, d: Math.hypot(g.x - k.x, g.y - k.y) }))
    .filter(({ g, d }) => g.count > 0 && d <= wildSight)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map(({ g, d }) => `${g.name} (${countWords(g.count)}, ${directionLabel(g.x - k.x, g.y - k.y)}, ~${fmtKm(km(d))}${g.category === 'predator' ? ', yırtıcı' : ''})`);
  lines.push(`GÖRÜNEN CANLILAR: ${animals.length ? animals.join('; ') : 'yok'}.`);

  // Görüş alanındaki goblin kampları (yalnızca bilinenler)
  const camps = economy.goblinCamps
    .filter((c) => k.knownCamps.has(c.id) && Math.hypot(c.x - k.x, c.y - k.y) <= SIGHT_PX)
    .map((c) => `${c.name} (${directionLabel(c.x - k.x, c.y - k.y)}, ~${fmtKm(km(Math.hypot(c.x - k.x, c.y - k.y)))})`);
  if (camps.length) lines.push(`GÖRÜLEN GOBLİN KAMPLARI: ${camps.join('; ')}.`);
  const raidable = economy.goblinCamps.filter((c) => k.knownCamps.has(c.id) && Math.hypot(c.x - k.x, c.y - k.y) * KM_PER_PX <= 1.5);
  if (raidable.length && !character.captive) {
    lines.push(
      `KAMPA YAKINSIN: ${raidable.map((c) => `${c.name} (nöbetçiler ve çadırlar seçiliyor${c.captives > 0 ? ', kafeslerde esirler var' : ''})`).join('; ')}. Saldırmak için "baskin" (tur), esirleri gizlice kurtarmak için "siz" eylemi.`
    );
  }

  // Bilinen yerleşimler (yön ve kuş uçuşu mesafe)
  const known = zones
    .filter((z) => z.city && (k.visitedSettlements.has(z.city.id) || isZoneKnown(k, z)))
    .map((z) => {
      const c = getZoneCenter(z);
      const d = km(Math.hypot(c.x - k.x, c.y - k.y));
      return { name: z.name, d, dir: directionLabel(c.x - k.x, c.y - k.y), here: k.currentSettlement === z.city!.id };
    })
    .sort((a, b) => a.d - b.d)
    .map((s) => (s.here ? `${s.name} (buradasın)` : `${s.name} (${s.dir}, kuş uçuşu ~${fmtKm(s.d)})`));
  if (known.length) lines.push(`BİLDİĞİN YERLEŞİMLER: ${known.join('; ')}.`);

  for (const l of describeTown(k, economy, minutes)) lines.push(l);
  if (k.currentSettlement) for (const l of describeMarket(k, economy, character)) lines.push(l);
  for (const l of describeBoard(k, economy)) lines.push(l);
  for (const l of describeGuild(k, economy, minutes)) lines.push(l);
  for (const l of describePlayerQuests(economy, minutes, k)) lines.push(l);

  for (const l of describeParty(k, character, minutes)) lines.push(l);

  if (encounter) lines.push(describeEncounter(encounter));
  const patrolSid = encounter?.kind === 'patrol' ? patrolProfile(encounter.label)?.sid ?? null : null;
  for (const l of describeSceneRelations(k, patrolSid)) lines.push(l);

  if (k.travel) {
    const m = travelMinutesLeft(k.travel);
    lines.push(`YOLCULUK: ${k.travel.destLabel} yönüne yürüyorsun, kalan ~${Math.floor(m / 60)} sa ${Math.round(m % 60)} dk.`);
  }

  lines.push('');
  lines.push('KARAKTER:');
  lines.push(describeCharacter(character));
  for (const l of describeProperty(character, k, minutes)) lines.push(l);
  for (const l of describeProgress(character, k, economy, minutes)) lines.push(l);
  lines.push('KARAKTERİN BİLDİKLERİ:');
  for (const b of character.background) lines.push(`- ${b}`);

  // Günlük: kervan gidiş gelişleri gibi sıradan kayıtlar en fazla birer kez, toplam 4 satır
  const recent = k.journal.filter((e, i, arr) => !/yola çıktı|teslimat aldı/.test(e.title) || arr.findIndex((x) => /yola çıktı|teslimat aldı/.test(x.title)) === i).slice(0, 4);
  if (recent.length) {
    lines.push('SON GÜNLÜK KAYITLARI (karakterin kendi gördükleri ve duydukları, yeniden eskiye):');
    for (const e of recent) {
      const t = `${e.title}${e.detail ? `: ${e.detail}` : ''}`;
      lines.push(`- [${e.timestampLabel}] ${t.length > 140 ? `${t.slice(0, 137)}…` : t}`);
    }
  }
  return lines.join('\n');
}
