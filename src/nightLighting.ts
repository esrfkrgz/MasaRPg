import { DayNightLighting } from './gameTime';

type LightKind = 'window' | 'brazier' | 'bonfire' | 'elven' | 'lantern' | 'water_glow';

interface ArchitecturalLight {
  x: number;
  y: number;
  kind: LightKind;
  /** Subtle scale multiplier (default 1.0) */
  scale?: number;
  seed: number;
}

interface TownAmbientPool {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rotation?: number;
  color: [number, number, number];
  opacity: number;
}

const LIGHT_STYLE: Record<
  LightKind,
  {
    haloR: number;
    coreR: number;
    haloColor: [number, number, number];
    coreColor: [number, number, number];
    haloAlpha: number;
    coreAlpha: number;
    flickerSpeed: number;
    flickerAmp: number;
  }
> = {
  window: {
    haloR: 7.5,
    coreR: 1.15,
    haloColor: [255, 184, 82],
    coreColor: [255, 232, 168],
    haloAlpha: 0.24,
    coreAlpha: 0.78,
    flickerSpeed: 2.2,
    flickerAmp: 0.04,
  },
  brazier: {
    haloR: 10.5,
    coreR: 1.45,
    haloColor: [255, 146, 52],
    coreColor: [255, 224, 142],
    haloAlpha: 0.34,
    coreAlpha: 0.88,
    flickerSpeed: 5.4,
    flickerAmp: 0.11,
  },
  bonfire: {
    haloR: 16.0,
    coreR: 2.1,
    haloColor: [255, 134, 44],
    coreColor: [255, 234, 162],
    haloAlpha: 0.42,
    coreAlpha: 0.94,
    flickerSpeed: 6.2,
    flickerAmp: 0.13,
  },
  elven: {
    haloR: 9.0,
    coreR: 1.25,
    haloColor: [255, 218, 136],
    coreColor: [255, 246, 210],
    haloAlpha: 0.24,
    coreAlpha: 0.76,
    flickerSpeed: 1.8,
    flickerAmp: 0.03,
  },
  lantern: {
    haloR: 9.0,
    coreR: 1.25,
    haloColor: [255, 178, 78],
    coreColor: [255, 236, 176],
    haloAlpha: 0.30,
    coreAlpha: 0.84,
    flickerSpeed: 3.6,
    flickerAmp: 0.07,
  },
  water_glow: {
    haloR: 12.0,
    coreR: 0,
    haloColor: [255, 172, 74],
    coreColor: [255, 220, 140],
    haloAlpha: 0.16,
    coreAlpha: 0,
    flickerSpeed: 3.1,
    flickerAmp: 0.08,
  },
};

// Gentle, strictly bounded warm ambient bounce confined strictly inside built-up settlement footprints
const TOWN_AMBIENT_POOLS: TownAmbientPool[] = [
  // Altınova walled city interior
  { x: 266, y: 826, rx: 108, ry: 78, rotation: -0.1, color: [255, 178, 86], opacity: 0.13 },
  // Yeşilkoru inner canal & pavilions
  { x: 2054, y: 782, rx: 108, ry: 88, rotation: 0.08, color: [255, 222, 146], opacity: 0.11 },
  // Çamlıyuva palisade interior
  { x: 504, y: 1304, rx: 58, ry: 44, rotation: -0.08, color: [255, 162, 68], opacity: 0.13 },
  // Başakbükü cottage cluster
  { x: 274, y: 186, rx: 48, ry: 24, rotation: -0.12, color: [255, 182, 88], opacity: 0.10 },
  // Söğütçay riverside cottages
  { x: 136, y: 452, rx: 38, ry: 28, rotation: -0.25, color: [255, 176, 82], opacity: 0.10 },
  // Goblin İni camp clearing
  { x: 872, y: 426, rx: 28, ry: 22, rotation: 0, color: [255, 128, 46], opacity: 0.14 },
];

// Pixel-accurately measured architectural lights placed directly on painted windows, braziers, bridges, piers & campfires
const WORLD_ARCHITECTURAL_LIGHTS: ArchitecturalLight[] = [
  // =========================================================================
  // 1. ALTINOVA (patch x=18, y=628, 460x460)
  // =========================================================================
  // South Double-Towered Main Gatehouse (braziers on both towers + warm archway)
  { x: 231, y: 908, kind: 'brazier', scale: 1.05, seed: 1.1 },
  { x: 260, y: 910, kind: 'brazier', scale: 1.05, seed: 1.4 },
  { x: 245, y: 926, kind: 'lantern', scale: 0.95, seed: 1.7 },
  // North Gate Tower & passage
  { x: 275, y: 728, kind: 'brazier', scale: 0.95, seed: 2.0 },
  { x: 275, y: 750, kind: 'lantern', scale: 0.8, seed: 2.3 },
  // Perimeter Wall Watchtower Braziers
  { x: 136, y: 824, kind: 'brazier', scale: 0.85, seed: 2.6 },
  { x: 162, y: 879, kind: 'brazier', scale: 0.85, seed: 2.9 },
  { x: 332, y: 877, kind: 'brazier', scale: 0.9, seed: 3.2 },
  { x: 378, y: 845, kind: 'brazier', scale: 0.9, seed: 3.5 },
  { x: 386, y: 785, kind: 'brazier', scale: 0.85, seed: 3.8 },
  { x: 340, y: 745, kind: 'brazier', scale: 0.85, seed: 4.1 },
  // Lord's Manor (NW Keep windows & courtyard)
  { x: 164, y: 760, kind: 'window', scale: 0.95, seed: 4.4 },
  { x: 186, y: 758, kind: 'window', scale: 0.95, seed: 4.7 },
  { x: 176, y: 742, kind: 'brazier', scale: 0.78, seed: 5.0 },
  { x: 212, y: 766, kind: 'lantern', scale: 0.78, seed: 5.3 },
  // Altın Başak Hanı (large timber tavern inside South Gate)
  { x: 288, y: 882, kind: 'window', scale: 1.25, seed: 5.6 },
  { x: 277, y: 874, kind: 'lantern', scale: 1.0, seed: 5.9 },
  // Büyük Pazar (Central Market Square lanterns)
  { x: 256, y: 840, kind: 'lantern', scale: 0.95, seed: 6.2 },
  { x: 275, y: 834, kind: 'lantern', scale: 0.9, seed: 6.5 },
  { x: 264, y: 856, kind: 'lantern', scale: 0.85, seed: 6.8 },
  // Half-timbered City Houses (crisp window pinpoints strictly on painted facades)
  { x: 164, y: 834, kind: 'window', scale: 0.85, seed: 7.1 },
  { x: 198, y: 849, kind: 'window', scale: 0.85, seed: 7.4 },
  { x: 216, y: 864, kind: 'window', scale: 0.9, seed: 7.7 },
  { x: 238, y: 880, kind: 'window', scale: 0.95, seed: 8.0 },
  { x: 232, y: 816, kind: 'window', scale: 0.95, seed: 8.3 },
  { x: 252, y: 800, kind: 'window', scale: 0.9, seed: 8.6 },
  { x: 246, y: 764, kind: 'window', scale: 0.8, seed: 8.9 },
  { x: 266, y: 774, kind: 'window', scale: 0.8, seed: 9.2 },
  { x: 292, y: 766, kind: 'window', scale: 0.85, seed: 9.5 },
  { x: 308, y: 784, kind: 'window', scale: 0.85, seed: 9.8 },
  { x: 296, y: 810, kind: 'window', scale: 0.95, seed: 10.1 },
  { x: 320, y: 816, kind: 'window', scale: 0.9, seed: 10.4 },
  { x: 336, y: 828, kind: 'window', scale: 0.9, seed: 10.7 },
  { x: 312, y: 854, kind: 'window', scale: 0.95, seed: 11.0 },
  { x: 352, y: 854, kind: 'window', scale: 0.85, seed: 11.3 },
  // Subtle warm shimmer on Altınçay beside the SE walls
  { x: 320, y: 904, kind: 'water_glow', scale: 1.0, seed: 11.6 },

  // =========================================================================
  // 2. YEŞİLKORU (patch x=1848, y=549, 420x420)
  // =========================================================================
  // Three Arched Canal Bridges & Western Canal Mouth
  { x: 2036, y: 714, kind: 'elven', scale: 0.9, seed: 20.1 },
  { x: 2044, y: 756, kind: 'elven', scale: 0.95, seed: 20.4 },
  { x: 2070, y: 832, kind: 'elven', scale: 0.95, seed: 20.7 },
  { x: 1938, y: 768, kind: 'elven', scale: 0.85, seed: 21.0 },
  // Yaprak Pazarı (Central Canal Quay Market)
  { x: 2062, y: 788, kind: 'elven', scale: 1.15, seed: 21.3 },
  { x: 2076, y: 778, kind: 'elven', scale: 1.0, seed: 21.6 },
  { x: 2054, y: 802, kind: 'elven', scale: 0.95, seed: 21.9 },
  // Falez Meclis Salonu (Grand Cliffside Council Hall)
  { x: 2134, y: 766, kind: 'elven', scale: 1.1, seed: 22.2 },
  { x: 2154, y: 762, kind: 'elven', scale: 1.15, seed: 22.5 },
  { x: 2168, y: 756, kind: 'elven', scale: 0.95, seed: 22.8 },
  // North & South High Arched Gates
  { x: 2056, y: 668, kind: 'elven', scale: 0.95, seed: 23.1 },
  { x: 2090, y: 884, kind: 'elven', scale: 0.95, seed: 23.4 },
  // Elven Pavilion Quarters (warm colonnade lights strictly on stone facades)
  { x: 1968, y: 712, kind: 'elven', scale: 0.85, seed: 23.7 },
  { x: 1988, y: 738, kind: 'elven', scale: 0.85, seed: 24.0 },
  { x: 1964, y: 752, kind: 'elven', scale: 0.8, seed: 24.3 },
  { x: 2012, y: 730, kind: 'elven', scale: 0.8, seed: 24.6 },
  { x: 1960, y: 802, kind: 'elven', scale: 0.85, seed: 24.9 },
  { x: 1982, y: 822, kind: 'elven', scale: 0.85, seed: 25.2 },
  { x: 2014, y: 846, kind: 'elven', scale: 0.9, seed: 25.5 },
  { x: 2086, y: 714, kind: 'elven', scale: 0.85, seed: 25.8 },
  { x: 2110, y: 702, kind: 'elven', scale: 0.8, seed: 26.1 },
  { x: 2122, y: 822, kind: 'elven', scale: 0.9, seed: 26.4 },
  { x: 2148, y: 834, kind: 'elven', scale: 0.85, seed: 26.7 },
  // Subtle golden reflections on the calm emerald canal
  { x: 2036, y: 778, kind: 'water_glow', scale: 0.9, seed: 27.0 },
  { x: 2068, y: 854, kind: 'water_glow', scale: 0.85, seed: 27.3 },

  // =========================================================================
  // 3. ÇAMLIYUVA (patch x=395, y=1190, 215x215)
  // =========================================================================
  // Central Ocak Meydanı Bonfire (exact stone fire ring)
  { x: 505, y: 1307, kind: 'bonfire', scale: 1.05, seed: 30.1 },
  // Great Clan Hall doorway & windows
  { x: 514, y: 1286, kind: 'window', scale: 1.0, seed: 30.4 },
  { x: 528, y: 1280, kind: 'window', scale: 0.85, seed: 30.7 },
  // Curved Inn & Workshop windows facing the plaza
  { x: 476, y: 1296, kind: 'window', scale: 0.9, seed: 31.0 },
  { x: 466, y: 1316, kind: 'window', scale: 0.85, seed: 31.3 },
  // SW Gatehouse Torches
  { x: 453, y: 1334, kind: 'brazier', scale: 0.82, seed: 31.6 },
  // 4 Pine-Top Watchtower Torches
  { x: 442, y: 1264, kind: 'brazier', scale: 0.72, seed: 31.9 },
  { x: 493, y: 1244, kind: 'brazier', scale: 0.72, seed: 32.2 },
  { x: 535, y: 1250, kind: 'brazier', scale: 0.72, seed: 32.5 },
  { x: 563, y: 1266, kind: 'brazier', scale: 0.72, seed: 32.8 },
  // Ring of Timber Lodges
  { x: 492, y: 1344, kind: 'window', scale: 0.8, seed: 33.1 },
  { x: 524, y: 1342, kind: 'window', scale: 0.8, seed: 33.4 },
  { x: 551, y: 1332, kind: 'window', scale: 0.8, seed: 33.7 },
  { x: 544, y: 1308, kind: 'window', scale: 0.78, seed: 34.0 },
  { x: 566, y: 1296, kind: 'window', scale: 0.78, seed: 34.3 },

  // =========================================================================
  // 4. BAŞAKBÜKÜ (patch x=147, y=62, 240x240)
  // =========================================================================
  // Buzulbükü Su Değirmeni (watermill on the river bend)
  { x: 293, y: 158, kind: 'lantern', scale: 0.82, seed: 40.1 },
  // Başak Ocağı Hanı (central village tavern)
  { x: 275, y: 184, kind: 'window', scale: 1.0, seed: 40.4 },
  // Individual Thatched Cottage Windows
  { x: 225, y: 189, kind: 'window', scale: 0.75, seed: 40.7 },
  { x: 238, y: 178, kind: 'window', scale: 0.72, seed: 41.0 },
  { x: 238, y: 194, kind: 'window', scale: 0.75, seed: 41.3 },
  { x: 252, y: 182, kind: 'window', scale: 0.78, seed: 41.6 },
  { x: 262, y: 204, kind: 'window', scale: 0.75, seed: 41.9 },
  { x: 278, y: 198, kind: 'window', scale: 0.82, seed: 42.2 },
  { x: 294, y: 196, kind: 'window', scale: 0.78, seed: 42.5 },
  { x: 292, y: 176, kind: 'window', scale: 0.8, seed: 42.8 },
  { x: 312, y: 170, kind: 'window', scale: 0.78, seed: 43.1 },
  { x: 310, y: 192, kind: 'window', scale: 0.78, seed: 43.4 },
  { x: 326, y: 182, kind: 'window', scale: 0.75, seed: 43.7 },

  // =========================================================================
  // 5. SÖĞÜTÇAY (patch x=13, y=326, 240x240)
  // =========================================================================
  // River Fishing Pier Lantern + warm water ripple glow
  { x: 91, y: 454, kind: 'lantern', scale: 0.82, seed: 50.1 },
  { x: 84, y: 456, kind: 'water_glow', scale: 0.72, seed: 50.4 },
  // Wooden Creek Bridge Lantern (north entry)
  { x: 149, y: 412, kind: 'lantern', scale: 0.7, seed: 50.7 },
  // Söğüt İskelesi Hanı & Riverside Log Cottages
  { x: 160, y: 448, kind: 'window', scale: 0.95, seed: 51.0 },
  { x: 118, y: 438, kind: 'window', scale: 0.78, seed: 51.3 },
  { x: 137, y: 428, kind: 'window', scale: 0.78, seed: 51.6 },
  { x: 162, y: 424, kind: 'window', scale: 0.75, seed: 51.9 },
  { x: 116, y: 454, kind: 'window', scale: 0.8, seed: 52.2 },
  { x: 144, y: 462, kind: 'window', scale: 0.78, seed: 52.5 },
  { x: 108, y: 474, kind: 'window', scale: 0.78, seed: 52.8 },
  { x: 134, y: 481, kind: 'window', scale: 0.72, seed: 53.1 },

  // =========================================================================
  // 6. GOBLİN İNİ (patch x=756, y=298, 240x240)
  // =========================================================================
  // Exact central painted campfire in front of the tents
  { x: 875, y: 437, kind: 'bonfire', scale: 0.92, seed: 60.1 },
  // Warm firelight spilling from inside the dark timber-shored cave mouth
  { x: 860, y: 404, kind: 'brazier', scale: 0.92, seed: 60.4 },
  // Crude torches by the left & right patched tents and camp stakes
  { x: 857, y: 429, kind: 'brazier', scale: 0.7, seed: 60.7 },
  { x: 887, y: 424, kind: 'brazier', scale: 0.7, seed: 61.0 },
  { x: 868, y: 444, kind: 'brazier', scale: 0.62, seed: 61.3 },
  { x: 885, y: 442, kind: 'brazier', scale: 0.62, seed: 61.6 },

  // =========================================================================
  // 7. İÇ GÖL TİCARET İSKELESİ (camliyuva_gol_yolu_east x=990, y=740)
  // =========================================================================
  // Wooden cargo shed doorway facing the pier
  { x: 1445, y: 983, kind: 'lantern', scale: 0.82, seed: 70.1 },
  // Wooden pier post lantern beside the moored rowboat + gentle water shimmer
  { x: 1488, y: 1002, kind: 'lantern', scale: 0.78, seed: 70.4 },
  { x: 1492, y: 1006, kind: 'water_glow', scale: 0.7, seed: 70.7 },
];

/**
 * Renders luminous moonlit-night (never pitch black!) and warm golden dawn/dusk atmosphere
 * directly over the world map canvas, followed by realistic pixel-accurate architectural lights.
 */
export function drawWorldDayNightAtmosphere(
  ctx: CanvasRenderingContext2D,
  mapWidth: number,
  mapHeight: number,
  lighting: DayNightLighting,
  timeSec: number
) {
  const { nightBlend, twilightWarmth, isDawn, lanternIntensity } = lighting;

  // 1. Warm golden sunset / soft rose dawn atmospheric wash
  if (twilightWarmth > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const r = 255;
    const g = Math.round(255 - twilightWarmth * (isDawn ? 42 : 66));
    const b = Math.round(255 - twilightWarmth * (isDawn ? 72 : 122));
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, mapWidth, mapHeight);

    ctx.globalCompositeOperation = 'screen';
    const warmGrad = ctx.createLinearGradient(mapWidth, 0, 0, mapHeight);
    if (isDawn) {
      warmGrad.addColorStop(0, `rgba(255, 194, 152, ${(twilightWarmth * 0.15).toFixed(3)})`);
      warmGrad.addColorStop(1, `rgba(110, 128, 178, ${(twilightWarmth * 0.07).toFixed(3)})`);
    } else {
      warmGrad.addColorStop(0, `rgba(255, 160, 88, ${(twilightWarmth * 0.19).toFixed(3)})`);
      warmGrad.addColorStop(1, `rgba(98, 86, 148, ${(twilightWarmth * 0.09).toFixed(3)})`);
    }
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, mapWidth, mapHeight);
    ctx.restore();
  }

  // 2. Luminous silvery-indigo moonlit night (keeps entire map clearly readable, never pitch black)
  if (nightBlend > 0.01) {
    ctx.save();

    const mr = Math.round(255 - nightBlend * 144); // -> 111
    const mg = Math.round(255 - nightBlend * 126); // -> 129
    const mb = Math.round(255 - nightBlend * 84);  // -> 171
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${mr}, ${mg}, ${mb})`;
    ctx.fillRect(0, 0, mapWidth, mapHeight);

    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(11, 20, 40, ${(nightBlend * 0.22).toFixed(3)})`;
    ctx.fillRect(0, 0, mapWidth, mapHeight);

    // Subtle silvery upper-right moonlight sheen matching the map's natural sun/moon angle
    ctx.globalCompositeOperation = 'screen';
    const moonGrad = ctx.createRadialGradient(
      mapWidth * 0.82,
      mapHeight * 0.14,
      80,
      mapWidth * 0.72,
      mapHeight * 0.35,
      mapWidth * 0.85
    );
    moonGrad.addColorStop(0, `rgba(176, 208, 255, ${(nightBlend * 0.11).toFixed(3)})`);
    moonGrad.addColorStop(0.55, `rgba(124, 162, 220, ${(nightBlend * 0.045).toFixed(3)})`);
    moonGrad.addColorStop(1, 'rgba(70, 96, 150, 0)');
    ctx.fillStyle = moonGrad;
    ctx.fillRect(0, 0, mapWidth, mapHeight);

    ctx.restore();
  }

  // 3. Realistic architectural night illumination (confined ambient bounce + crisp tiny window/torch pinpoints)
  if (lanternIntensity > 0.02) {
    ctx.save();

    // 3a. Soft low-opacity warm ground bounce strictly inside each town's built-up area
    ctx.globalCompositeOperation = 'screen';
    for (const pool of TOWN_AMBIENT_POOLS) {
      const a = pool.opacity * lanternIntensity;
      if (a <= 0.005) continue;
      const [r, g, b] = pool.color;
      ctx.save();
      ctx.translate(pool.x, pool.y);
      if (pool.rotation) ctx.rotate(pool.rotation);
      ctx.scale(1, pool.ry / pool.rx);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, pool.rx);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(${r}, ${Math.round(g * 0.88)}, ${Math.round(b * 0.75)}, ${(a * 0.45).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${Math.round(g * 0.75)}, 40, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, pool.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3b. Tight individual light spill halos & crisp pinpoint window/brazier/bonfire/lantern cores
    ctx.globalCompositeOperation = 'lighter';
    for (const light of WORLD_ARCHITECTURAL_LIGHTS) {
      const st = LIGHT_STYLE[light.kind];
      const sc = light.scale ?? 1.0;

      const flicker =
        1 +
        Math.sin(timeSec * st.flickerSpeed + light.seed * 4.3) * st.flickerAmp +
        Math.sin(timeSec * (st.flickerSpeed * 1.67) + light.seed * 8.1) *
          (st.flickerAmp * 0.55);

      const haloAlpha = st.haloAlpha * lanternIntensity * flicker;
      const haloR = st.haloR * sc * (0.97 + flicker * 0.03);
      const [hr, hg, hb] = st.haloColor;

      if (haloAlpha > 0.01 && haloR > 0.5) {
        const grad = ctx.createRadialGradient(
          light.x,
          light.y,
          0,
          light.x,
          light.y,
          haloR
        );
        grad.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, ${Math.min(0.65, haloAlpha).toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(${hr}, ${Math.round(hg * 0.84)}, ${Math.round(hb * 0.62)}, ${(haloAlpha * 0.36).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${hr}, ${Math.round(hg * 0.7)}, 30, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(light.x, light.y, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (st.coreR > 0) {
        const coreAlpha = Math.min(1, st.coreAlpha * lanternIntensity * flicker);
        const [cr, cg, cb] = st.coreColor;
        ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${coreAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(light.x, light.y, st.coreR * sc, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

/**
 * Renders subtle warm golden-hour sunset/dawn glow over the City Detail View canvas
 * during dawn/dusk transitions (night itself is rendered by cross-fading to the
 * pixel-locked generated moonlit night panorama!).
 */
export function drawCityDetailTwilightOverlay(
  ctx: CanvasRenderingContext2D,
  imgW: number,
  imgH: number,
  lighting: DayNightLighting
) {
  const { twilightWarmth, isDawn } = lighting;
  if (twilightWarmth <= 0.01) return;

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const r = 255;
  const g = Math.round(255 - twilightWarmth * (isDawn ? 34 : 56));
  const b = Math.round(255 - twilightWarmth * (isDawn ? 60 : 106));
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, imgW, imgH);

  ctx.globalCompositeOperation = 'screen';
  const grad = ctx.createLinearGradient(imgW, 0, 0, imgH);
  if (isDawn) {
    grad.addColorStop(0, `rgba(255, 196, 156, ${(twilightWarmth * 0.15).toFixed(3)})`);
    grad.addColorStop(1, `rgba(116, 134, 186, ${(twilightWarmth * 0.06).toFixed(3)})`);
  } else {
    grad.addColorStop(0, `rgba(255, 158, 86, ${(twilightWarmth * 0.19).toFixed(3)})`);
    grad.addColorStop(1, `rgba(92, 82, 144, ${(twilightWarmth * 0.08).toFixed(3)})`);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, imgW, imgH);
  ctx.restore();
}
