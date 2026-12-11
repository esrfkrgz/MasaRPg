import type { SettlementId, WorldEconomyState } from '../economySimulation';
import { pushWorldEvent } from '../economySimulation';
import { LEADER_FAMILIES, type LeaderPerson } from '../leaderFamilies';
import { rememberNpc } from '../npcLife';
import type { PlayerKnowledge } from '../playerKnowledge';
import { addRumor } from '../rumorNetwork';
import { getSettlementName } from '../settlementPolitics';
import type { InstantResult } from './actions';
import type { PlayerCharacter } from './character';
import { rollDie } from './dice';
import { formatMoney } from './items';
import { actorLabel, shiftReputation } from './playerWorld';
import { addBounty, fold, prog, progressChanged, shiftFaction, skillCheck } from './skills';
import { getPlace, peopleHere } from './town';

/**
 * Sırlar: yönetici ailelerin gizli tuttukları (leaderFamilies.ts `secret`).
 *
 * Oyuncu ipucu toplar: handa/pazarda kulak kabartır ("kulak", sokak bilgisi), kayıtları ve
 * defterleri karıştırır ("arastir", okuma) ya da sır sahibinin yakınlarını konuşturur ("sor", ruh sezisi).
 * İki ipucu sırrı açar. Açılan sırla üç şey yapılabilir:
 *  - şantaj: para, karaborsa gözünde ün; sır sahibi düşman olur, ihbar edebilir (kelle).
 *  - ifşa: kötülükse halk minnettar olur; masum bir sırsa ifşa eden dedikoducu sayılır.
 *  - sakla: sır sahibine sırrının sende güvende olduğunu söylersin; derin bir güven doğar.
 * Hikâye zincirleri (storyChains) bu sırların bazılarını kendi yoluyla da açabilir; bu katman
 * oyuncunun kendi elleriyle kazdığı yoldur.
 */

export type SecretUse = 'santaj' | 'ifsa' | 'sakla';

export interface SecretProgress {
  clues: number;
  used?: SecretUse;
}

interface SecretDef {
  id: string;
  name: string;
  sid: SettlementId;
  text: string;
  /** İlk ipucu: belirsiz bir fısıltı */
  hint: string;
  /** Kötülük mü (ifşası halkın işine yarar) yoksa masum bir gizlilik mi */
  dark: boolean;
}

/** Her sırrın ilk ipucu ve niteliği (sır metninin kendisi leaderFamilies.ts'te) */
const HINTS: Record<string, { hint: string; dark: boolean }> = {
  aldric: { hint: 'Kervanbaşları Lord\'un konağından çıkarken pek memnun görünüyormuş; tuz gelirinden söz ediliyor.', dark: false },
  elise: { hint: 'Leydi son günlerde hazine defterlerine fazlaca bakıyormuş, ama kimseye bir şey demiyor.', dark: false },
  roland: { hint: 'Geçen kışki "devriye kazası"nda ölen iki askerin aileleri hikâyenin tutmadığını fısıldıyor.', dark: true },
  liora: { hint: 'Genç hanım arşivden çıkarken bir defteri sıkı sıkı tutuyormuş, yüzü bembeyazmış.', dark: false },
  cedric: { hint: 'Kıtlık zamanı karaborsacıların neden hiç yakalanmadığı sorulunca herkes Hazinedar\'ın adını anıp susuyor.', dark: true },
  ithrael: { hint: 'Yaşlı elfler Büyük Yangın\'dan söz edilince Konsey Başı\'nın gözlerini kaçırdığını söylüyor.', dark: false },
  maelis: { hint: 'Her kış Yeşilkoru\'dan Altınova\'ya, kayıtlara geçmeyen küçük bir paket yola çıkıyormuş.', dark: false },
  caelen: { hint: 'Çam Ateşi Hanı\'nda "Sessiz Ok" diye bir okçu iş alıyormuş; elf gibi yürüyormuş.', dark: false },
  vaeryn: { hint: 'Dördüncü Dal\'ın adamları Çamlıyuva\'nın Vaşakkulak tarafında sık görülüyor.', dark: true },
  garron: { hint: 'Klan reisi eskiden en önde avlanırmış; şimdi av yerine meclisten çıkmıyor.', dark: false },
  rinna: { hint: 'Klan kasasına giren elf malı komisyonu, satılan mala göre hep eksik kalıyormuş.', dark: true },
  kaia: { hint: 'Kurtpençe\'lerin kızı geceleri bir elf okçuyla ormana çıkıyormuş.', dark: false },
  morwen: { hint: 'Morwen Ana, Vaşakkulak\'ların adı anılınca susup eski bir bileziğe dokunuyormuş.', dark: false },
  varek: { hint: 'Ormandaki av azalırken Vaşakkulak çadırlarında kürk yığılıyormuş.', dark: true },
  godric: { hint: 'Kötü yıllarda bile Muhtar\'ın ambarı garip biçimde dolu kalıyormuş.', dark: false },
  marta: { hint: 'Değirmenci kadın Altınova\'ya her gidişinde Hazinedar\'ın kapısında bekliyormuş.', dark: false },
  wren: { hint: 'Muhtar\'ın kızı handa bir kervancıyla fısıldaşırken görülmüş.', dark: false },
  oswin: { hint: 'Söğütçay neden hiç goblin baskını yemiyor? Yaşlılar sonbahar balığından söz edip susuyor.', dark: true },
  garrett: { hint: 'Geçen kış elf sınırına yakın ormandan taze çam kütükleri gelmiş.', dark: true },
  hilda: { hint: 'Hilda Hanım her sonbahar balık sepetlerini sayıyormuş, sanki bir şey arıyor.', dark: false },
  arlo: { hint: 'Arlo bir sonbahardan beri dedesinin yanında tuhaf derecede sessizmiş.', dark: false },
};

function allSecrets(): SecretDef[] {
  const out: SecretDef[] = [];
  for (const fam of LEADER_FAMILIES) {
    for (const p of fam.members as LeaderPerson[]) {
      if (!p.secret) continue;
      const h = HINTS[p.id];
      out.push({ id: p.id, name: p.name, sid: fam.settlementId, text: p.secret, hint: h?.hint ?? `${p.name} hakkında fısıltılar dönüyor.`, dark: h?.dark ?? false });
    }
  }
  return out;
}
let cache: SecretDef[] | null = null;
function secrets(): SecretDef[] {
  return (cache ??= allSecrets());
}

function state(c: PlayerCharacter): Record<string, SecretProgress> {
  return (prog(c).secrets ??= {});
}

const KNOWN_AT = 2;

export function isSecretKnown(c: PlayerCharacter, id: string): boolean {
  return (c.prog?.secrets?.[id]?.clues ?? 0) >= KNOWN_AT;
}

/** Bu yerleşimde henüz açılmamış ya da kullanılmamış sırlar; yarım kalanlar önde */
function openHere(c: PlayerCharacter, sid: SettlementId, exclude?: string): SecretDef[] {
  const st = state(c);
  return secrets()
    .filter((s) => s.sid === sid && s.id !== exclude && (st[s.id]?.clues ?? 0) < KNOWN_AT)
    .sort((a, b) => (st[b.id]?.clues ?? 0) - (st[a.id]?.clues ?? 0));
}

function gainClue(c: PlayerCharacter, s: SecretDef): string {
  const st = state(c);
  const cur = (st[s.id] ??= { clues: 0 });
  cur.clues++;
  progressChanged();
  if (cur.clues >= KNOWN_AT) {
    return `SIR AÇILDI: ${s.name} hakkında gerçeği artık biliyorsun: ${s.text} Bununla ne yapacağın sana kalmış ("sir" islem "kullan", kisi "${s.name}", secim "santaj" | "ifsa" | "sakla").`;
  }
  return `İPUCU: ${s.hint} (Bir ipucu daha bulursan ${s.name} hakkındaki gerçek ortaya çıkar.)`;
}

const RESEARCH_PLACES = ['archive', 'manor', 'caravanyard', 'harbor', 'market'];

export interface SecretCtx {
  k: PlayerKnowledge;
  economy: WorldEconomyState;
  character: PlayerCharacter;
  minutes: number;
}

export function resolveSecretAction(ctx: SecretCtx, islem: string, kisi?: string, secim?: string): InstantResult {
  const { k, economy, character: c, minutes: now } = ctx;
  const sid = k.currentSettlement as SettlementId | null;
  if (!sid) return { minutes: 0, text: 'SIR (motor): Sırlar insanların arasında dolaşır; bir yerleşimin içinde olmalısın.' };
  const lm = getPlace(k);
  const name = getSettlementName(sid);
  const op = fold(islem || 'kulak');

  if (op.startsWith('kulak') || op.startsWith('dinle')) {
    if (lm !== 'tavern' && lm !== 'market' && lm !== 'streets' && lm !== 'harbor')
      return { minutes: 0, text: 'SIR (motor): Kulak kabartmak için kalabalık bir yer gerekir: han, pazar, sokaklar ya da iskele.' };
    // Kalabalıkta yalnızca fısıltı (ilk ipucu) duyulur; gerçeğin kendisi kayıtlarda ya da yakınların ağzındadır
    const pool = openHere(c, sid).filter((x) => (state(c)[x.id]?.clues ?? 0) === 0);
    if (!pool.length)
      return {
        minutes: 30,
        text: openHere(c, sid).length
          ? `SIR (motor): Kalabalıkta duyulacak her fısıltıyı duydun; şimdi peşine düşmen gerek: kayıtları araştır ("sir" islem "arastir") ya da ailenin bir üyesini konuştur ("sir" islem "sor").`
          : `SIR (motor): ${name} hakkında kulağına çalınan her şeyi zaten biliyorsun; yeni bir fısıltı yok.`,
      };
    const chk = skillCheck(c, 'sokak', 'sezgi', 13, now, { label: 'Kulak kabartmak', words: ['duydun', 'bir şey çıkmadı'] });
    const notes = [...chk.notes];
    if (!chk.ok) {
      if (chk.natural === 'felaket') {
        notes.push(shiftReputation(economy, sid, -1) ?? '');
        return { minutes: 60, diceLogs: [chk.log], text: `SIR (motor): Fazla meraklı göründün; masadakiler susup sana dik dik baktı. Burada başkalarının işine burnunu sokan bir yabancı diye anılacaksın. ${notes.join(' ')}`.trim() };
      }
      return { minutes: 60, diceLogs: [chk.log], text: `SIR (motor): Bir saat boyunca konuşulanları dinledin ama işe yarar bir şey duymadın. ${notes.join(' ')}`.trim() };
    }
    const pickOne = pool[rollDie(pool.length) - 1];
    return { minutes: 60, diceLogs: [chk.log], text: `SIR (motor): ${gainClue(c, pickOne)} ${notes.join(' ')}`.trim() };
  }

  if (op.startsWith('arast') || op.startsWith('kurcala') || op.startsWith('defter')) {
    if (!lm || !RESEARCH_PLACES.includes(lm))
      return { minutes: 0, text: 'SIR (motor): Kayıtlar ve defterler arşivde, konakta, kervansarayda, iskelede ya da pazar kâtiplerinde olur.' };
    const pool = openHere(c, sid).filter((s) => (state(c)[s.id]?.clues ?? 0) >= 1);
    if (!pool.length)
      return { minutes: 30, text: 'SIR (motor): Neyi aradığını bilmeden defter karıştırmak boşuna; önce bir fısıltı duymalısın ("sir" islem "kulak").' };
    const chk = skillCheck(c, 'okuma', 'zeka', 14, now, { label: 'Kayıtları karıştırmak', words: ['buldun', 'bulamadın'] });
    if (!chk.ok) {
      const caught = chk.natural === 'felaket' || rollDie(100) <= 15;
      if (caught) {
        const rn = shiftReputation(economy, sid, -3);
        return { minutes: 120, diceLogs: [chk.log], text: `SIR (motor): Yetkisiz kayıt karıştırırken yakalandın; seni kapı dışarı ettiler. ${rn ?? ''} ${chk.notes.join(' ')}`.trim() };
      }
      return { minutes: 120, diceLogs: [chk.log], text: `SIR (motor): İki saat boyunca kayıtları karıştırdın; aradığına benzer bir şey yoktu. ${chk.notes.join(' ')}`.trim() };
    }
    return { minutes: 120, diceLogs: [chk.log], text: `SIR (motor): ${gainClue(c, pool[0])} ${chk.notes.join(' ')}`.trim() };
  }

  if (op.startsWith('sor')) {
    if (!kisi) return { minutes: 0, text: 'SIR (motor): Kime soracağını yaz (kisi).' };
    const here = lm ? peopleHere(economy, sid, lm) : [];
    const w = fold(kisi);
    const who = here.find((p) => fold(p.name).includes(w) || w.includes(fold(p.name).split(' ')[0]));
    if (!who) return { minutes: 0, text: `SIR (motor): ${kisi} burada değil.` };
    // Yalnızca yönetici aileden biri, kendi ailesinin sırlarına ışık tutabilir
    const fam = LEADER_FAMILIES.find((f) => f.settlementId === sid && f.members.some((m) => m.id === who.id));
    if (!fam) return { minutes: 20, text: `SIR (motor): ${who.name} yönetici ailenin içinden biri değil; ailenin sırlarını bilmez.` };
    const pool = openHere(c, sid, who.id).filter((s) => fam.members.some((m) => m.id === s.id));
    if (!pool.length) return { minutes: 20, text: `SIR (motor): ${who.name} ailesi hakkında sana söyleyebileceği yeni bir şey yok.` };
    const trust = economy.npcs?.[who.id]?.trust ?? 0;
    const chk = skillCheck(c, 'ruh', 'karizma', 15 - Math.floor(trust / 20), now, { label: `${who.name} ile içten konuşmak`, words: ['ağzından kaçırdı', 'kapandı'] });
    if (!chk.ok) {
      const n = economy.npcs?.[who.id];
      if (n) n.trust = Math.max(-100, n.trust - 5);
      return { minutes: 30, diceLogs: [chk.log], text: `SIR (motor): ${who.name} sorularından rahatsız oldu ve konuyu değiştirdi; sana biraz daha mesafeli. ${chk.notes.join(' ')}`.trim() };
    }
    return { minutes: 30, diceLogs: [chk.log], text: `SIR (motor): ${who.name} bir an dalgın, ağzından bir şey kaçırdı. ${gainClue(c, pool[0])} ${chk.notes.join(' ')}`.trim() };
  }

  if (op.startsWith('kullan') || op === 'santaj' || op === 'ifsa' || op === 'sakla') {
    const use = (op === 'santaj' || op === 'ifsa' || op === 'sakla' ? op : fold(secim ?? '')) as string;
    const target = kisi ? fold(kisi) : '';
    const s = secrets().find((x) => isSecretKnown(c, x.id) && !state(c)[x.id].used && (!target || fold(x.name).includes(target) || target.includes(x.id)));
    if (!s) return { minutes: 0, text: 'SIR (motor): Elinde kullanılmamış böyle bir sır yok.' };
    if (s.sid !== sid) return { minutes: 0, text: `SIR (motor): ${s.name} ${getSettlementName(s.sid)} yerleşiminde; bunun için orada olmalısın.` };
    const st = state(c)[s.id];
    const n = economy.npcs?.[s.id];
    const label = actorLabel(c, economy, sid);
    if (use.startsWith('santaj')) {
      st.used = 'santaj';
      const pay = s.dark ? 400 + rollDie(400) : 150 + rollDie(200);
      c.money += pay;
      if (n) n.trust = Math.max(-100, n.trust - 50);
      const notes = [shiftFaction(c, 'karaborsa', 8), shiftFaction(c, 'soylular', -8)];
      if (n) rememberNpc(n, now, `${c.name} sırrını öğrenip ona şantaj yaptı.`, 3);
      // Sır sahibi her zaman susmaz: ihbar edebilir
      if (rollDie(100) <= (s.dark ? 20 : 35)) notes.push(addBounty(c, sid, 80, `${s.name} kişisine şantaj`, now));
      progressChanged();
      return { minutes: 30, text: `SIR (motor): ${s.name} ile baş başa kaldın ve bildiklerini ima ettin. Sustun, karşılığında ${formatMoney(pay)} aldın. Artık sana kin besliyor. ${notes.filter(Boolean).join(' ')}`.trim() };
    }
    if (use.startsWith('ifsa')) {
      st.used = 'ifsa';
      if (n) {
        n.trust = Math.max(-100, n.trust - 60);
        rememberNpc(n, now, `${c.name} sırrını herkesin önüne döktü.`, 3, true);
      }
      economy.npcFlags ??= {};
      const old = economy.npcFlags[s.id];
      const flag = 'Sırrı ortaya döküldü';
      economy.npcFlags[s.id] = { text: old ? `${old.text} · ${flag}` : flag, inactive: old?.inactive, at: now };
      pushWorldEvent(economy, 'npc', now, `${s.name} hakkında bir sır ortaya çıktı`, `${label} ortaya döktü: ${s.text}`, sid);
      addRumor(economy, {
        topic: s.dark ? 'stranger_good' : 'stranger_bad',
        origin: sid,
        at: now,
        subjectId: `oyuncu:sir:${s.id}`,
        place: getSettlementName(sid),
        actor: label,
        what: s.dark ? `${s.name} hakkındaki kirli gerçeği ortaya çıkarmış` : `${s.name} hakkında herkesin bilmemesi gereken bir şeyi yaymış`,
        lifeDays: 30,
        rep: s.dark ? 6 : -4,
      });
      const notes = [shiftReputation(economy, sid, s.dark ? 6 : -4), shiftFaction(c, 'soylular', s.dark ? 4 : -6)];
      progressChanged();
      return {
        minutes: 60,
        text: `SIR (motor): ${s.name} hakkındaki gerçeği ortaya döktün. ${
          s.dark ? 'Halkın bir kısmı sana minnettar; ailesi ise bunu unutmayacak.' : 'Kimseye zararı olmayan bir gizliliği yaydığın için insanlar seni dedikoducu sayacak.'
        } ${notes.filter(Boolean).join(' ')}`.trim(),
      };
    }
    if (use.startsWith('sakla')) {
      st.used = 'sakla';
      if (n) {
        n.trust = Math.min(100, n.trust + 25);
        rememberNpc(n, now, `${c.name} sırrını bildiğini söyledi ve kimseye söylemeyeceğine söz verdi.`, 3);
      }
      progressChanged();
      return { minutes: 30, text: `SIR (motor): ${s.name} ile baş başa konuştun: sırrını bildiğini ama kimseye söylemeyeceğini söyledin. Önce korktu, sonra sana derin bir güven duydu; artık senin sırdaşın.` };
    }
    return { minutes: 0, text: 'SIR (motor): Seçim "santaj", "ifsa" ya da "sakla" olmalı.' };
  }
  return { minutes: 0, text: 'SIR (motor): İşlem "kulak", "arastir", "sor" ya da "kullan" olmalı.' };
}

/** Anlatıcı özeti: bilinen ve yarım kalan sırlar (yalnızca oyuncunun bildikleri) */
export function describeSecrets(c: PlayerCharacter, sid: SettlementId | null): string[] {
  const st = c.prog?.secrets;
  if (!st) return [];
  const lines: string[] = [];
  for (const s of secrets()) {
    const p = st[s.id];
    if (!p) continue;
    if (p.clues >= KNOWN_AT) {
      lines.push(`- ${s.name} (${getSettlementName(s.sid)}): ${s.text}${p.used ? ` [${p.used === 'santaj' ? 'şantaj yaptın' : p.used === 'ifsa' ? 'ortaya döktün' : 'saklamaya söz verdin'}]` : ' [henüz kullanmadın]'}`);
    } else if (!sid || s.sid === sid) {
      lines.push(`- ${s.name} hakkında bir fısıltı: ${s.hint} (bir ipucu daha gerek)`);
    }
  }
  if (!lines.length) return [];
  return ['BİLDİĞİN SIRLAR ("sir" islem "kulak" | "arastir" | "sor" kisi | "kullan" kisi secim santaj/ifsa/sakla):', ...lines];
}
