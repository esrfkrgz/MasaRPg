import type { SettlementId, TradeRouteId, WorldEconomyState } from '../economySimulation';
import { getNpcProfile } from '../npcLife';
import { isSecretRel } from '../npcSocial';
import { getSettlementRumors, type RumorTopic } from '../rumorNetwork';
import { getSettlementName } from '../settlementPolitics';

/**
 * NPC'nin "konuşma konuları": simülasyonda olup bitenden, o kişinin mesleğine ve yerine göre
 * bilebileceği 1–3 şey. Anlatıcı bunları kişinin ağzından, sorulursa ya da sohbet açılırsa söyletir.
 * Sayılar söylentiden gelir (abartılı olabilir); gizli ilişkiler buraya girmez.
 */

type Bent = 'muhafiz' | 'tuccar' | 'ciftci' | 'avci' | 'meyhane' | 'sifaci' | 'genel';

function bentOf(occupation: string): Bent {
  const o = occupation.toLocaleLowerCase('tr');
  if (/muhafız|asker|nöbet|devriye|komutan|bekçi|kaptan/.test(o)) return 'muhafiz';
  if (/tüccar|tacir|kervan|esnaf|dükkân|satıcı|pazar|sarraf|tefeci/.test(o)) return 'tuccar';
  if (/çiftçi|rençper|çoban|değirmen|fırın|ekmek|bahçe|bağ/.test(o)) return 'ciftci';
  if (/avcı|oduncu|kürk|balık|tuzak|iz sür|orman/.test(o)) return 'avci';
  if (/meyhane|han|aşçı|garson|çalgı|ozan|dansçı/.test(o)) return 'meyhane';
  if (/şifa|hekim|ebe|otacı|rahip/.test(o)) return 'sifaci';
  return 'genel';
}

const INTEREST: Record<Bent, RumorTopic[]> = {
  muhafiz: ['goblin_raid', 'goblin_raid_threat', 'hobgoblin', 'camp_sighted', 'camp_split', 'infiltration', 'crime_wave', 'riot', 'stranger_bad', 'stranger_goblins'],
  tuccar: ['price', 'black_market', 'drought', 'refugees', 'goblin_raid', 'crime_wave', 'fire', 'family_tension'],
  ciftci: ['livestock_theft', 'drought', 'predator', 'infiltration', 'price', 'bear_raid'],
  avci: ['predator', 'legend_wolf', 'white_stag', 'bear_raid', 'wildfire', 'fish', 'camp_sighted', 'stranger_beast'],
  meyhane: ['family_tension', 'party_feat', 'party_split', 'adventurer_death', 'camp_cleared', 'stranger_good', 'stranger_bad', 'hobgoblin', 'riot'],
  sifaci: ['plague', 'fire', 'refugees', 'adventurer_death', 'predator'],
  genel: [],
};

function routeHubs(id: string): SettlementId[] {
  return id.split('-') as SettlementId[];
}

export interface TopicOpts {
  /** Kişinin bildiği yerleşim (sakin: oturduğu yer; yolcu/devriye: geldiği yer) */
  sid: SettlementId;
  occupation: string;
  minutes: number;
  /** Kişinin kendi id'si (kendi ilişkisini dedikodu diye anlatmasın) */
  selfId?: string;
  /** Yolda karşılaşılan biri mi */
  road?: boolean;
}

export function talkTopics(economy: WorldEconomyState, o: TopicOpts): string[] {
  const out: string[] = [];
  const bent = bentOf(o.occupation);
  const want = INTEREST[bent];
  const rumors = getSettlementRumors(economy, o.sid, o.minutes, 10);
  const picked = [...rumors].sort((a, b) => {
    const wa = want.includes(a.topic) ? 0 : 1;
    const wb = want.includes(b.topic) ? 0 : 1;
    return wa - wb || a.ageDays - b.ageDays;
  });
  for (const r of picked.slice(0, o.road ? 2 : 2)) out.push(`${r.text} (${r.reliability.toLocaleLowerCase('tr')})`);

  // Tehlikeli yollar: yolda herkes, şehirde muhafız ve tüccar bilir
  if (o.road || bent === 'muhafiz' || bent === 'tuccar') {
    for (const [rid, rd] of Object.entries(economy.routeDanger ?? {}) as [TradeRouteId, { isDangerous: boolean }][]) {
      if (!rd?.isDangerous) continue;
      const hubs = routeHubs(rid);
      if (!hubs.includes(o.sid)) continue;
      out.push(`${hubs.map(getSettlementName).join('–')} yolu son günlerde tehlikeli; kervanlar soyulmuş, yalnız yürünmez`);
      break;
    }
  }

  // Hasat: çiftçi, fırıncı, tüccar konuşur
  const h = economy.harvest;
  if (h && (bent === 'ciftci' || bent === 'tuccar' || (bent === 'genel' && h.quality === 'kuraklik'))) {
    if (h.quality === 'kuraklik') out.push('bu yıl kuraklık var; ekinler yanıyor, ekmek daha da pahalanacak');
    else if (h.quality === 'zayif') out.push('bu yılki hasat cılız; ambarlar dolmayacak, kışa kaygıyla bakılıyor');
    else if (h.quality === 'bereketli') out.push('bu yıl hasat bereketli; ambarlar taşıyor, fiyatlar düşer');
  }

  // Balıkçı: ırmak ve göldeki balık stoğu
  if (/balık/.test(o.occupation.toLocaleLowerCase('tr'))) {
    const f = economy.nature?.fish;
    if (f && Math.min(f.irmak, f.gol) < 0.6) out.push(`ağlar boş dönüyor; ${f.irmak < f.gol ? 'ırmakta' : 'gölde'} balık iyice azaldı, çok avlandı`);
    else if (f && Math.max(f.irmak, f.gol) > 1.15) out.push(`bu sıralar ${f.irmak > f.gol ? 'ırmakta' : 'gölde'} balık bol, ağlar dolu çıkıyor`);
  }

  // Mülteciler bu yerleşime sığınmışsa
  for (const g of economy.refugees ?? []) {
    if (g.to !== o.sid || g.count <= 0) continue;
    out.push(`${getSettlementName(g.from)} tarafından goblin korkusuyla kaçan ${g.count > 20 ? 'kalabalık' : 'birkaç aile'} köylü buraya sığındı`);
    break;
  }

  // Yerel dedikodu: gizli olmayan flört ve nişanlar (yalnızca şehirde, kendi ilişkisi değil)
  if (!o.road) {
    const soc = economy.npcSocial;
    for (const c of soc?.courtships ?? []) {
      if (c.a === o.selfId || c.b === o.selfId) continue;
      if (isSecretRel(economy, c.a, c.b)) continue;
      const pa = getNpcProfile(c.a);
      if (!pa || pa.settlementId !== o.sid) continue;
      const other = c.bIsNpc ? getNpcProfile(c.b)?.short ?? c.bName : c.bName;
      if (c.weddingAt && c.weddingAt > o.minutes) out.push(`${pa.short} ile ${other} yakında evleniyor, herkes düğünü konuşuyor`);
      else if (c.engagedAt) out.push(`${pa.short} ile ${other} nişanlandı`);
      else if (c.letters >= 2) out.push(`${pa.short} ile ${other} arasında bir şeyler var diye fısıldaşılıyor`);
      else continue;
      break;
    }
  }
  return out.slice(0, 3);
}

/** Kartta tek satır: boşsa '' */
export function topicsLine(economy: WorldEconomyState, o: TopicOpts): string {
  const t = talkTopics(economy, o);
  return t.length ? t.join(' | ') : '';
}
