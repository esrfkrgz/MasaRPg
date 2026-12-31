import type { MergedMapZone } from '../cityPatch';
import { WEATHER_META, type SettlementId, type WorldEconomyState } from '../economySimulation';
import { escortSid } from './acquaintance';
import { describeScene, readScene } from './scene';
import { describeAllowed } from './options';
import { describeCustody } from './custody';
import { describeCommunal } from './communal';
import { getGameCalendar, INITIAL_GAME_MINUTES } from '../gameTime';
import { getSettlementName } from '../settlementPolitics';
import { applyLivingWorldToCell, type HexCellData, type WorldHexEnvironment } from '../hexEnvironment';
import { GRID_COLS, GRID_ROWS, HEX_WIDTH, KM_PER_PX, hexKey, hexToCenter, pixelToHex } from '../mapGrid';
import { SIGHT_PX, isZoneKnown, getZoneCenter, type PlayerKnowledge } from '../playerKnowledge';
import { describeCharacter, type PlayerCharacter } from './character';
import { agoText } from './personalMemory';
import { describeEncounter, patrolProfile, type Encounter } from './combat';
import { currentPlace, describeTown } from './town';
import { readSceneMark, type SceneMark } from './sceneChange';
import { isHeldAtGate, strangerLore } from '../strangers';
import { describeSpot } from './actions';
import { SETTLEMENT_LORE, WORLD_LORE, yearLabel } from '../lore';
import { describeMarket } from './trade';
import { describeParty, describeSceneRelations } from './party';
import { describeBoard, describePlayerQuests } from './quests';
import { describeGuild } from './guildPlayer';
import { describeProperty } from './property';
import { describeProgress } from './progressStep';
import { describeSecrets } from './secrets';
import { describeLeverage } from './plight';
import { describeMinds } from './npcMind';
import { describeApproach } from './approach';
import { legendOf } from '../natureLife';
import { describeRoadTraffic } from './roadTraffic';

const LEGEND_SIGN: Record<string, string> = {
  alpha_wolf: 'yerde olağandışı iri bir kurt izi, bir avucu aşıyor; yanında sürünün izleri. Avcıların anlattığı o kurt bu civarda olmalı',
  white_stag: 'bir ağacın gövdesinde gümüş gibi beyaz tüyler takılı kalmış; çok iri, çatallı bir geyiğin izi. Masallardaki ak geyik mi?',
  old_bear: 'bir kayın gövdesi boy hizasının üstüne kadar pençelenmiş, yerde kova büyüklüğünde ayı izleri; yaşlı ve kocaman bir ayı',
};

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

export function canopyLabel(cover: number): string {
  if (cover >= 85) return 'çok sık orman, görüş birkaç yüz metre';
  if (cover >= 60) return 'sık ağaçlık';
  if (cover >= 30) return 'seyrek ağaçlık';
  if (cover >= 10) return 'tek tük ağaç';
  return 'açık arazi';
}

/**
 * Mazgalın sayısal özelliklerini (nem, verim, geçit, tehlike, şifalı ot, eğim, yol, tarla işi,
 * görülmeyen hayvanların izleri, duyulan su) karakterin hissedebileceği sözlere çevirir.
 * Sayı ya da kaynağın adı anlatıcıya gitmez; yalnızca görülen, duyulan, koklanan.
 */
export function cellSensations(env: WorldHexEnvironment, base: HexCellData, economy: WorldEconomyState, k: PlayerKnowledge, minutes: number): string[] {
  if (base.terrain === 'sea' || base.terrain === 'lake') return [];
  const c = applyLivingWorldToCell(base, economy);
  const out: string[] = [];
  const cal = getGameCalendar(minutes);
  const winter = cal.season === 'winter';
  const wild = c.terrain !== 'settlement';
  const hk = pixelToHex(k.x, k.y);
  const burnt = Boolean(hk && (economy.nature?.burned?.[hexKey(hk.col, hk.row)] ?? 0) > minutes);
  // Zemin ve nem
  if (c.moisture >= 75) out.push(winter ? 'toprak donmuş çamur, her yer ıslak' : 'toprak ıslak ve yumuşak, yosun ve eğrelti bol, hava nemli');
  else if (c.moisture <= 25) out.push(winter ? 'toprak kuru ve sert, ayaz kemikte' : 'toprak kuru, yere düşmüş yapraklar ayak altında çıtırdıyor');
  // Geçit
  if (c.accessibility <= 30) out.push('çalılık, dikenler ve devrik gövdeler yürümeyi zorlaştırıyor');
  else if (c.accessibility >= 75 && wild) out.push('zemin açık, yürümesi kolay');
  // Eğim
  if (c.avgNeighborSlopeM >= 60) out.push('arazi dik ve engebeli; her yönde iniş çıkış var');
  else if (c.avgNeighborSlopeM <= 6 && wild) out.push('arazi neredeyse dümdüz');
  // Verim (açık arazide)
  if ((c.terrain === 'plains' || c.terrain === 'farmland') && !winter && !burnt) {
    if (c.fertility >= 70) out.push('otlar gür, toprak kara ve verimli');
    else if (c.fertility <= 25) out.push('bitki örtüsü cılız, toprak taşlı');
  }
  // Şifalı otlar (ormanda; mevsim dışı değilse)
  if (c.herbRichnessPct != null && !winter && !burnt) {
    if (c.herbRichnessPct >= 90 && c.moisture >= 40) out.push('ağaçların dibinde yabani otlar ve şifalı bitkiler bol; havada adaçayı ve kekik kokusu');
    else if (c.herbRichnessPct < 40) out.push('otlar seyrek, bazı yerlerde yolunmuş gibi; birileri buradan ot toplamış');
  }
  // Yol ve tarla işi
  if (c.roadConditionLabel) out.push(`yolun durumu: ${c.roadConditionLabel.toLocaleLowerCase('tr')}`);
  if (c.ruralWorkNote) out.push(`tarlalarda: ${c.ruralWorkNote.toLocaleLowerCase('tr')}`);
  // Görülmeyen ama izi kalan hayvanlar (görüş dışında, ~3 km içinde)
  const dense = c.forestCover >= 60;
  const seen = dense ? 1.0 : (SIGHT_PX * 0.6) * KM_PER_PX;
  const near = economy.wildlifeGroups
    .map((g) => ({ g, d: Math.hypot(g.x - k.x, g.y - k.y) * KM_PER_PX }))
    .filter(({ g, d }) => g.count > 0 && d > seen && d <= 3)
    .sort((a, b) => a.d - b.d);
  const prey = near.find(({ g }) => g.category !== 'predator');
  const pred = near.find(({ g }) => g.category === 'predator');
  const legPrey = prey ? legendOf(economy, prey.g.id) : undefined;
  const legPred = pred ? legendOf(economy, pred.g.id) : undefined;
  if (prey) out.push(legPrey ? LEGEND_SIGN[legPrey.kind] : `yerde taze hayvan izleri ve dışkı var (${prey.g.name} geçmiş olmalı)`);
  if (pred) out.push(legPred ? LEGEND_SIGN[legPred.kind] : `bir ağacın kabuğunda pençe izleri, yerde iri bir yırtıcının izi (${pred.g.name}); yakınlarda dolaşıyor olabilir`);
  // Orman yangını ve yanık arazi
  const fire = economy.nature?.wildfire;
  if (fire && fire.until > minutes) {
    const p = hexToCenter(fire.col, fire.row);
    const d = Math.hypot(p.x - k.x, p.y - k.y) * KM_PER_PX;
    const dir = directionLabel(p.x - k.x, p.y - k.y);
    if (d <= 1.5) out.push(`${dir} yanda orman yanıyor: alev uğultusu, çatırdayan dallar, göz yakan duman; oraya girmek ölüm demek`);
    else if (d <= 10) out.push(`${dir} yönünden ağır bir duman kokusu geliyor; gökyüzünün o yanı ${cal.phase === 'night' ? 'kızıl bir ışıkla parlıyor' : 'gri-turuncuya çalmış'}, kül taneleri uçuşuyor`);
  }
  if (burnt) out.push('burası yakın zamanda yanmış: yer kül ve kömür, kararmış gövdeler dikiliyor, ne kuş sesi var ne av; ot ve yiyecek bulmak çok zor');
  // Görülmeyen bir kampın etkisi: iz ve koku, adı yok
  const camp = c.nearbyCampInfluence;
  if (camp && camp.distanceKm <= 3 && !k.knownCamps.has(camp.campId)) out.push('rüzgârda keskin, pis bir koku; yerde küçük çıplak ayak izleri ve kemirilmiş kemikler');
  // Tehlike hissi (kaynağı söylenmez)
  if (c.danger >= 60) out.push('etraf tekinsiz: kuşlar susmuş, sanki bir şey pusuda');
  else if (c.danger >= 40) out.push('tedirgin edici bir sessizlik var');
  // Duyulan su (görüş dışında da)
  const h = pixelToHex(k.x, k.y);
  if (h && c.terrain !== 'river' && c.terrain !== 'lake' && c.terrain !== 'sea') {
    let best: { d: number; t: string; x: number; y: number } | null = null;
    for (let row = h.row - 2; row <= h.row + 2; row++) {
      for (let col = h.col - 2; col <= h.col + 2; col++) {
        const n = env.cells.get(hexKey(col, row));
        if (!n || (n.terrain !== 'river' && n.terrain !== 'lake' && n.terrain !== 'sea')) continue;
        const p = hexToCenter(col, row);
        const d = Math.hypot(p.x - k.x, p.y - k.y);
        if (!best || d < best.d) best = { d, t: n.terrain, x: p.x, y: p.y };
      }
    }
    if (best && km(best.d) <= 4) {
      const dir = directionLabel(best.x - k.x, best.y - k.y);
      out.push(best.t === 'river' ? `${dir} yönünden akan su sesi geliyor` : best.t === 'sea' ? `${dir} yönünden dalga sesi ve tuz kokusu geliyor` : `${dir} yönünden serin, nemli bir esinti geliyor; orada durgun bir su olmalı`);
    } else if (!k.currentSettlement) out.push('yakında su yok: ne ses ne iz (dere, pınar, kuyu uydurma; soran birine yerli "yakında yok" der)');
  }
  return out;
}

function cellSenses(env: WorldHexEnvironment, base: HexCellData, economy: WorldEconomyState, k: PlayerKnowledge, minutes: number): string[] {
  const out = cellSensations(env, base, economy, k, minutes);
  if (!out.length) return [];
  return [`ÇEVRENİN HİSSİ (karakterin gördüğü, duyduğu, kokladığı; anlatıya katabilirsin, her tur hepsini sayma): ${out.join('; ')}.`];
}

/**
 * Havanın bedene ve yürüyüşe etkisi: motor yağmurda yavaşlatıp yoruyor, kışın ve gece
 * üşütüyor, yaz öğlesi susatıyor. Anlatıcı bunu bilsin ki "rahat bir yürüyüş" anlatmasın.
 */
function weatherFeel(w: string, season: string, phase: string, inTown: boolean): string {
  const out: string[] = [];
  if (w === 'storm') out.push('rüzgâr yüzü kamçılıyor, yağmur pelerinden içeri işliyor; yol çamur, adımlar ağır ve insan çabuk yoruluyor');
  else if (w === 'rain') out.push('yağmur giysileri ıslatıyor, toprak kayganlaşmış; yürüyüş yavaşlıyor, ıslaklık yoruyor');
  else if (w === 'snow') out.push(inTown ? 'kar sokakları örtmüş, ayaz kemiğe işliyor' : 'kar her yeri örtmüş, her adımda bata çıka ilerleniyor; nefes buhar oluyor, ayaz kemiğe işliyor; karda izler apaçık kalıyor');
  if (w !== 'snow' && season === 'winter') out.push('hava dondurucu; ateşsiz ve sıcak giysisiz uzun durulmaz');
  else if (w === 'clear' && season === 'summer' && phase === 'day') out.push('güneş yakıyor; açıkta yürüyen çabuk susar');
  else if (phase === 'night' && season !== 'summer' && w !== 'snow') out.push('gece serin, açıkta üşütür');
  return out.length ? ` Hissi: ${out.join('; ')}.` : '';
}

/** O anki sahnenin izi (sceneChange.ts farkı bundan çıkarır) */
export function sceneMarkNow({ k, economy, env, zones, minutes }: Pick<BriefInput, 'k' | 'economy' | 'env' | 'zones' | 'minutes'>): SceneMark {
  const hex = pixelToHex(k.x, k.y);
  const cell = hex ? env.cells.get(hexKey(hex.col, hex.row)) : undefined;
  const canopy = cell && (cell.terrain === 'forest' || cell.forestCover >= 10) ? canopyLabel(cell.forestCover) : '';
  return readSceneMark(k, economy, env, zones, minutes, currentPlace(k), canopy, cell ? cellSensations(env, cell, economy, k, minutes) : []);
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

/**
 * Karakterin geçmişi: ilk günlerde "hiçbir şey bilmiyorsun", sonra bu diyarda geçen zamana göre.
 * (Başlangıç satırları yıllarca aynı kalınca anlatıcı kahraman olmuş birine yabancı muamelesi yapıyordu.)
 */
function backgroundLines(c: PlayerCharacter, k: PlayerKnowledge, minutes: number): string[] {
  const days = Math.floor((minutes - INITIAL_GAME_MINUTES) / (24 * 60));
  if (days < 3) return c.background.map((b) => b.replace('insanları ve dilleri bilmiyorsun', 'insanları bilmiyorsun'));
  const span = days < 30 ? `${days} gün` : days < 360 ? `${Math.round(days / 30)} ay` : `${Math.floor(days / 360)} yılı aşkın bir süre`;
  const places = [...k.visitedSettlements].map((s) => getSettlementName(s as SettlementId)).filter(Boolean);
  return [
    `Bu dünyadan değilsin; ${span} önce bir ormanda, nasıl geldiğini bilmeden uyandın. Geldiğin yeri hâlâ kimseye tam anlatamıyorsun.`,
    `O günden beri bu diyarda yaşıyorsun${places.length ? `; ${places.slice(0, 5).join(', ')} yerleşimlerini kendi gözünle gördün` : ''}${k.met.size ? `, ${k.met.size} kişiyle tanıştın` : ''}. Artık buranın yollarını ve insanlarını tanıyorsun; yabancılığın sadece kökeninde.`,
  ];
}

export function buildPlayerBrief({ k, economy, env, zones, character, minutes, encounter }: BriefInput): string {
  const lines: string[] = [];
  const cal = getGameCalendar(minutes);
  const weather = WEATHER_META[economy.weather];
  lines.push('Ortak Dil: herkes konuşur, goblinler kırık dökük.');
  lines.push(WORLD_LORE);
  lines.push(`ZAMAN: ${yearLabel(cal.year)}, ${cal.day}. Gün, saat ${cal.formattedTime} (${cal.phaseLabel.toLocaleLowerCase('tr')}), ${cal.seasonLabel.toLocaleLowerCase('tr')}.`);
  lines.push(`HAVA: ${weather.label}.${weatherFeel(economy.weather, cal.season, cal.phase, Boolean(k.currentSettlement))}`);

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

  if (cell) for (const l of cellSenses(env, cell, economy, k, minutes)) lines.push(l);

  // Görülen canlılar
  const wildSight = dense ? 1.0 / KM_PER_PX : sightPx * 0.6;
  const animals = economy.wildlifeGroups
    .map((g) => ({ g, d: Math.hypot(g.x - k.x, g.y - k.y) }))
    .filter(({ g, d }) => g.count > 0 && d <= wildSight)
    .sort((a, b) => a.d - b.d)
    .slice(0, 4)
    .map(({ g, d }) => `${g.name} (${countWords(g.count)}, ${directionLabel(g.x - k.x, g.y - k.y)}, ~${fmtKm(km(d))}${g.category === 'predator' ? ', yırtıcı' : ''})`);
  lines.push(`GÖRÜNEN CANLILAR: ${animals.length ? animals.join('; ') : 'yok'}.`);
  for (const l of describeRoadTraffic(k, economy, zones, minutes, dense ? HEX_WIDTH * 1.2 : SIGHT_PX, Boolean(cell?.roadConditionLabel || cell?.terrain === 'road'))) lines.push(l);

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

  // Yakındaki yerleşimlerin yabancıya bakışı: yerliler bilir, kimse buna aykırı söz vermez
  if (!k.currentSettlement) {
    const near = zones
      .filter((z) => z.city)
      .map((z) => {
        const c = getZoneCenter(z);
        return { sid: z.city!.id as SettlementId, d: Math.hypot(c.x - k.x, c.y - k.y) };
      })
      .sort((a, b) => a.d - b.d)
      .slice(0, 2)
      .map((x) => strangerLore(x.sid))
      .filter(Boolean);
    if (near.length) {
      lines.push(
        `YAKINDAKİ YERLEŞİMLERİN YABANCIYA BAKIŞI (bölgenin yerlileri bunu bilir, karakter bilmeyebilir; kişiler buna aykırı söz vermez, kapıdan kolayca girileceğini vaat etmez): ${near.join(' | ')}`
      );
    }
  }

  // Bir yerleşimin çevresindeysen fark edilen işaretler (iz, işaret, ses, duman)
  for (const l of describeApproach(k, zones)) lines.push(l);
  const spot = describeSpot(k);
  if (spot) lines.push(spot);

  if (k.currentSettlement && SETTLEMENT_LORE[k.currentSettlement]) lines.push(`YERLİLERİN BİLDİĞİ: ${SETTLEMENT_LORE[k.currentSettlement]}`);
  // Sorguda ya da hücredeyken çarşı, pano ve oradaki halk sahnede değildir
  const scene = readScene({ k, economy, character, minutes }, encounter);
  if (!scene.confined) {
    for (const l of describeTown(k, economy, minutes)) lines.push(l);
    if (k.currentSettlement) for (const l of describeMarket(k, economy, character)) lines.push(l);
    for (const l of describeCommunal(economy, k.currentSettlement)) lines.push(l);
    for (const l of describeBoard(k, economy)) lines.push(l);
    for (const l of describeGuild(k, economy, minutes)) lines.push(l);
  }
  for (const l of describePlayerQuests(economy, minutes, k)) lines.push(l);

  for (const l of describeParty(k, character, minutes)) lines.push(l);

  for (const l of describeScene(scene)) lines.push(l);
  for (const l of describeAllowed({ k, economy, character, minutes }, encounter ?? null)) lines.push(l);
  if (encounter) lines.push(describeEncounter(encounter));
  const patrolSid = encounter?.kind === 'patrol' ? patrolProfile(encounter.label)?.sid ?? null : null;
  const escort = escortSid(economy);
  for (const l of describeSceneRelations(k, escort ?? patrolSid, escort != null)) lines.push(l);
  for (const l of describeMinds({ k, economy, zones, character, minutes })) lines.push(l);
  for (const l of describeCustody(economy, minutes)) lines.push(l);

  lines.push('');
  lines.push('KARAKTER:');
  lines.push(describeCharacter(character));
  for (const l of describeProperty(character, k, minutes, !!k.currentSettlement && isHeldAtGate(economy, k.currentSettlement))) lines.push(l);
  for (const l of describeProgress(character, k, economy, minutes)) lines.push(l);
  for (const l of describeLeverage(economy, k, minutes)) lines.push(l);
  for (const l of describeSecrets(character, k.currentSettlement)) lines.push(l);
  lines.push('KARAKTERİN BİLDİKLERİ:');
  for (const b of backgroundLines(character, k, minutes)) lines.push(`- ${b}`);

  // Günlük: kervan gidiş gelişleri gibi sıradan kayıtlar en fazla birer kez, toplam 4 satır
  const recent = k.journal.filter((e, i, arr) => !/yola çıktı|teslimat aldı/.test(e.title) || arr.findIndex((x) => /yola çıktı|teslimat aldı/.test(x.title)) === i).slice(0, 4);
  if (recent.length) {
    lines.push('SON GÜNLÜK KAYITLARI (karakterin kendi gördükleri ve duydukları, yeniden eskiye):');
    for (const e of recent) {
      const t = `${e.title}${e.detail ? `: ${e.detail}` : ''}`;
      lines.push(`- [${agoText(minutes, e.atMinutes)}] ${t.length > 140 ? `${t.slice(0, 137)}…` : t}`);
    }
  }
  return lines.join('\n');
}
