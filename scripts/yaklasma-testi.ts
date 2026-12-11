// Geçici test: son otomatik kayıttan başsız güneye yürüyüş. Çalıştırma: npx tsx scripts/yaklasma-testi.ts <otomatik kayıt> [tekrar]
import { readFileSync } from 'node:fs';
const { WALLED_CITIES, NAMED_REGIONS } = await import('../src/worldData');
const { getMergedCityZone, getMergedRegionZone } = await import('../src/cityPatch');
const { buildWorldHexEnvironment } = await import('../src/hexEnvironment');
const { startWalk, advanceWalk, walkSummary, getEncounter, forceEncounter } = await import('../src/narrator/actions');
const { KM_PER_PX } = await import('../src/mapGrid');
const revive = (t: string) => JSON.parse(t, (_k, v) => (v && typeof v === 'object' && typeof v.__t === 'string' && 'v' in v ? (v.__t === 'Map' ? new Map(v.v) : v.__t === 'Set' ? new Set(v.v) : v.__t === 'Num' ? Number(v.v) : v.v) : v));
const zones = [...WALLED_CITIES.map((c) => getMergedCityZone(c)), ...NAMED_REGIONS.map((r) => getMergedRegionZone(r))];
const env = buildWorldHexEnvironment(null, zones);
const raw = readFileSync(process.argv[2], 'utf8').split('\n')[1];
const runs = Number(process.argv[3] ?? 5);
const { nearestApproach } = await import('../src/narrator/approach');
const yk = WALLED_CITIES.find((c) => c.id === 'yesilkoru')!;
for (let r = 0; r < runs; r++) {
  const d = revive(raw);
  const k = d.knowledge;
  const ctx = { k, economy: d.economy, env, zones, character: d.character, minutes: d.minutes };
  forceEncounter(null);
  console.log(`\n=== Koşu ${r + 1}: başlangıç Yeşilkoru'ya ${(Math.hypot(yk.hitArea.cx - k.x, yk.hitArea.cy - k.y) * KM_PER_PX).toFixed(1)} km`);
  for (let leg = 0; leg < 8; leg++) {
    const w = startWalk(ctx as never, { dx: 0, dy: 1, label: 'güney' }, 45);
    let out = { stop: null as string | null, diceLog: null as string | null };
    while (!out.stop) out = advanceWalk(ctx as never, w, 5);
    console.log(`- ${walkSummary(w)} | DUR: ${out.stop}${out.diceLog ? ` [${out.diceLog}]` : ''} | şehre ${(Math.hypot(yk.hitArea.cx - k.x, yk.hitArea.cy - k.y) * KM_PER_PX).toFixed(1)} km, sınıra ${nearestApproach(k, zones)?.km.toFixed(1) ?? '-'} km`);
    if (getEncounter()) break;
    if (!/süre doldu|patika|işaret/.test(out.stop!)) break;
  }
}
if (process.argv[4] === 'harita') {
  const { pixelToHex, hexKey } = await import('../src/mapGrid');
  const x0 = Number(process.argv[5] ?? 1981);
  for (let y = 560; y <= 1100; y += 20) {
    const h = pixelToHex(x0, y)!;
    const c = env.cells.get(hexKey(h.col, h.row))!;
    console.log(y, c.terrain, 'patrol', c.patrolEncounterPct, c.patrolForceName, 'etki', c.settlementInfluence, 'şehre', (Math.hypot(yk.hitArea.cx - x0, yk.hitArea.cy - y) * KM_PER_PX).toFixed(1));
  }
}
if (process.argv[4] === 'durum') {
  const { describeApproach } = await import('../src/narrator/approach');
  const d = revive(raw);
  console.log(describeApproach(d.knowledge, zones).join('\n'));
  const { buildPlayerBrief } = await import('../src/narrator/worldBrief');
  const b = buildPlayerBrief({ k: d.knowledge, economy: d.economy, env, zones, character: d.character, minutes: d.minutes });
  console.log(b.split('\n').filter((l: string) => /^(KONUM|ÇEVRE|GÖRÜNEN)/.test(l)).join('\n'));
}
if (process.argv[4] === 'his') {
  const { buildPlayerBrief } = await import('../src/narrator/worldBrief');
  const d = revive(raw);
  for (const [x, y] of [[1500, 900], [1200, 1300], [2400, 700], [900, 600], [1800, 1500]]) {
    d.knowledge.x = x; d.knowledge.y = y;
    const b = buildPlayerBrief({ k: d.knowledge, economy: d.economy, env, zones, character: d.character, minutes: d.minutes });
    console.log(x, y, b.split('\n').filter((l: string) => /^(KONUM|ÇEVRENİN)/.test(l)).join(' || ').replace('ÇEVRENİN HİSSİ (karakterin gördüğü, duyduğu, kokladığı; anlatıya katabilirsin, her tur hepsini sayma)', 'HİS'));
  }
}
