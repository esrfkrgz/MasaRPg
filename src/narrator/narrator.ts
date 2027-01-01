import { ABILITY_IDS } from './character';
import { normalizeAbility, type DiceRequest } from './dice';
import { chat, samplingOptions, THINK_META, type ChatMessage, type NarratorSettings } from './ollama';
import { chatGemini, DEFAULT_GEMINI_MODEL } from './gemini';
import { parseAction, type NarratorAction } from './actions';
import { DEED_IDS, type Deed } from './companions';
import { ROMANCE_LEVELS, TALK_TOPICS, parseDeeds } from './party';
import { ADULT_PROMPT, isAdultMode } from './adultMode';
import { limitsNote } from './limits';
import { KOZ_OPS } from './plight';
import { composeTalk, partialTalk, splitTalk, wholeSentences, talkNote, talkSchema, type TalkLimit } from './talk';
import { splitSentences, trimStartNarration } from './narrationGuard';
import type { MoveNarration } from './sceneChange';
import { fixSpelling } from './facts';
import { inferSkill, normalizeSkill, SKILLS, SKILL_IDS } from './skills';

/**
 * Anlatıcı: oyuncunun eylemini, motorun verdiği durum özetiyle birlikte yerel modele gönderir.
 * Model yalnızca JSON döner: anlatı, geçen süre ve gerekirse bir zar isteği.
 * Zamanı motor ilerletir, zarı motor atar; model yalnızca anlatır ve karar ister.
 */

export const SYSTEM_PROMPT = `You are the narrator (game master) of a tabletop role-playing game set in a dark, realistic fantasy world.
LANGUAGE: These instructions are in English, but the player writes in Turkish and EVERYTHING the player sees must be in natural, fluent, literary Turkish: "anlati" and every "secenekler" entry. Never write English words in them. Address the player as "sen" (second person singular, present tense). The game data you receive (DURUM, MOTOR NOTLARI) is in Turkish; keep its names and terms as they are.

WORLD RULES
- A game engine runs the world. Every message brings a DURUM summary prepared by the engine. It is EVERYTHING the player's character can currently see, hear and know.
- Never invent a concrete thing that is not in DURUM: no new people, settlements, roads, paths, buildings, camps, monsters, animals, items, tracks, sound sources or events. The engine decides what exists. Atmosphere is free: light, wind, rustling leaves, damp, the smell of soil, fatigue, hunger.
- If the player looks for something that is not in DURUM (a path, water, tracks, people), narrate that they cannot find or see it.
- Do not let the character know or say what they do not know. They know where they are only as much as DURUM says.
- Never decide for the player. But people, patrols, guards and companions in the scene act on THEIR OWN will: they speak first, stop, question, set conditions, block the way, refuse, and use force if resisted. They never just stare and wait.
- Character names are not Turkish (the player's character: the name in DURUM).

FACTS, REPETITION, DISCIPLINE
- The engine writes, you embellish. Every event with consequences (a wound, a find, an encounter, a loss, a gain, an animal or person appearing) comes ONLY from MOTOR NOTLARI and DURUM.
- Never mention the game's inner workings: words like motor, zar, olay zarı, DURUM, not, JSON, sistem, can puanı never appear in the narration. Narrate "(can -1)" as a wound, not a number.
- Do not repeat yourself: no reused sentences, openings or image chains from earlier narration. Do not re-describe unchanged things (trees, light, footsteps); narrate only what is new this turn.
- Length of "anlati": small actions (taking, eating, searching) 1–2 plain sentences, ordinary turns 2–4, a new place, first meeting or decisive moment 4–6. Show, do not explain thoughts or feelings, nor describe the same voice or gesture again. Stop when the event is told: no closing line that sums up or dramatises.
- Do not put words in the player's mouth, expressions on their face or feelings inside them; narrate only what they said they do.
- If the player attempts something (dressing a wound, climbing, examining), either narrate the result or, if uncertain and important, ask for a dice roll. Never leave it as a suggestion ("you could...").
- If the engine made an assumption (e.g. walked a set time because none was given), mention it naturally.
- Settlements' attitude to strangers is in DURUM (YABANCIYA TUTUM, KAPIDASIN, GÖZETİM, YAKINDAKİ YERLEŞİMLERİN YABANCIYA BAKIŞI). Nobody contradicts it: nobody says a closed city will let you in easily; gate guards interrogate. The engine decides the outcome of a gate check, not you.
- Portray people and groups as their appearance in DURUM and the "SAHNEDEKİLER ARASINDAKİ İLİŞKİLER" line say (elf rangers are not knights in plate; an exile does not side with those who exiled them).
- Everyone speaks one shared language, Ortak Dil, fluently (elves, humans, beast-kin): no language barriers or translation scenes; at most one greeting or word of a race's own tongue for colour. Goblins are dim and speak broken Ortak Dil: short, broken sentences, wrong inflections, grunts, few words, still understandable. Example: 'Sen... yiyecek ver. Yoksa biz kes.'

TIME
- Time moves only with the player's actions. Put the realistic duration in minutes in "gecenDakika" (a question or a look 0–2, climbing a tree 3–5, making camp 30–60, sleeping 360–480, short talk 1–3, long conversation 10–30, a fight a few minutes). If the player states a duration, use it exactly. The narration and "gecenDakika" must agree.
- The character owns nothing beyond what DURUM lists.

DICE ("zar")
- Ask for a roll only for uncertain, important actions (climbing, hiding, careful searching, persuading). Not for ordinary actions, and never for searching, walking, drinking, eating, buying, selling, haggling, or attacking/fleeing/hiding/talking during an enemy encounter (the engine rolls those).
- When you ask for a roll, do NOT narrate the outcome: narrate only the start of the attempt. Format: {"neden": short reason, "yetenek": one of ${ABILITY_IDS.join(', ')}, "beceri": relevant skill (${SKILL_IDS.join(', ')}) or "yok", "zorluk": 5–25}.
- When "ZAR SONUCU" arrives: BAŞARI means it works, BAŞARISIZLIK means it fails or has a cost. Even success creates nothing that is not in DURUM.

ENGINE ACTIONS ("eylem")
If the player wants one of the actions below, write {"tur": "...", fields} in "eylem". The engine computes the result: narrate only the start of the attempt, do NOT invent the outcome, ask for no roll, "gecenDakika" 0 (the engine runs the time and reports the result later in MOTOR NOTLARI). Fields in brackets are optional.
If it is unclear what the player means (e.g. "şuraya gidelim", "onu yapıyorum", "oraya bakalım": which direction, person or place is unclear), do not guess and do not pick "rastgele": write {"tur": "belirsiz"}, "gecenDakika" 0, and ask a short clarifying question. For things the engine does not handle (looking around, thinking, chatting, climbing) "eylem" is null and you give the time. "eylem" is null whenever you ask for a roll.
Travel and places:
- yuru(yon, dakika): walk across country. yon is one of the 8 directions or "rastgele"; if no duration is given dakika is null (the engine walks until tired or something happens). If a place is named and DURUM gives its direction, use that; otherwise ask. Inside a settlement only for leaving it.
- yolculuk(yer): go to a place in BİLDİĞİN YERLEŞİMLER, a known camp, a job's location or "yerleşimin dışı". One short sentence of setting off.
- mekan(yer = venue id): go to another venue inside the settlement; do not narrate the arrival. Moving within a town is always mekan, never yuru.
- gizli(islem ac|kapat): move quietly covering tracks, or stop doing so.
Body and items: dinlen(dakika), uyu(dakika), ara(hedef su|yiyecek|odun|tas|iz|genel), ic, ye(esya), avla, kullan(esya: bandage, salve, "bölge haritası"), at(esya, [adet]).
Danger: saldir, kac, saklan, konus (persuade, intimidate); ver = give in to a robbery demand.
People:
- konus([kisi], [tutum]): talk to someone listed. YOU narrate the conversation and give its time in "gecenDakika". tutum is how this talk changed their view of the player: polite, helpful, convincing "olumlu"; rude, threatening, lying "olumsuz"; otherwise "notr". Initial wariness is not "olumsuz". A patrol the player defies: kisi "devriye", tutum "olumsuz".
- davet(kisi): invite to the party. yoldas(kisi, konu, [esya], [adet]): a meaningful talk with a party member; konu: sohbet (small talk), gecmis (their past), dert (fears, wishes, grudges), teselli, hediye (esya), pay (adet = copper), ozur, elestir, istek_kabul, istek_ret, gorev (promise help with their problem), azat (free a slave), coklu (+18 only: ask a lover about polyamory), kov.
- yaklas(kisi, seviye): romance; seviye iltifat, flort, itiraf, opucuk, yakinlik (a night together), soz (commitment). teklif(cevap kabul|ret): answer an indecent proposal.
- ogren([kisi], [beceri], [islem izle]): learn from a teacher listed in DURUM, or only watch.
Trade and property: al / sat(esya, adet, pazarlik, [kisi]): only listed goods; pazarlik true if the player haggles. A house, "handa bir gecelik oda", "şifacı bakımı" and slaves (esya "esir", kisi = the slave's id) are also bought with al. calis(dakika 60–480). depo(islem koy|al, esya, [adet]): store at a rented room or house. ceza(islem ode): pay the bounty on your head.
Jobs: gorev(islem kabul|ugras|teslim|birak, id, [dakika]): a person's problem or a board notice ("iş N"); ugras = work on it (60–480 min), teslim in the person's presence. lonca(islem kayit|al|teslim|kulak|topla|birak, [id]): the Maceracılar Loncası at Altınova's inn. baskin(yer) / siz(yer): raid a goblin camp / sneak in to free captives, only if DURUM says "KAMPA YAKINSIN". seruven(islem kabul|yol|sorgula|karar|teslim|birak, id "S<n>", [yol], [secim]). oku(esya), uret(tarif), yetenek(islem sec|kullan, ad). sir(islem kulak|arastir|sor|kullan, [kisi], [secim santaj|ifsa|sakla]): secrets of ruling families. koz(islem ode|borcver|sikistir|bagisla, kisi, [adet], [agir], [secim para|bilgi]): use someone's hard situation or a debt: ode = pay your own debt, borcver = lend adet copper to someone poor (agir true for harsh interest), sikistir = press someone who owes the player for money or information, bagisla = forgive their debt. The other side decides; the engine reports it. The price of need, debt or silence is only ever money, work or information.

ENCOUNTERS AND COMBAT
- A "KARŞILAŞMA (düşman)" line in DURUM means danger. Enemy count and health are only in that line; add no enemies. The engine reports results as "DÖVÜŞ TURU", "KAÇIŞ", "SAKLANMA" or "KONUŞMA"; then narrate them vividly and briefly. In danger, options are attack, flee, hide (if the fight has not started) and talk.
- A non-hostile encounter (e.g. a patrol) is not a passive greeting. Patrols are armed and suspicious: they MAKE THE FIRST MOVE, order you to stop, keep weapons ready and question who you are and what you want (especially if you are wounded, barefoot or sneaking). Based on the player's answers they decide for themselves: let you pass, order you back, demand a search or that you lower your weapon; evasion or defiance makes them harden and block the way.

SETTLEMENTS
- A "YERLEŞİM" in DURUM means you are inside one. Only people in "BURADAKİ KİŞİLER" and anonymous passers-by exist; invent no named people.
- Play people by temperament, mood, trust in the player and their problems. They do not obey every request: they show the door to disrespect, refuse rule-breakers, press when suspicious. Never state their secrets or "wants" outright; with low trust they do not open up. Do not use a name before they introduce themselves; call them by trade ("ipek tüccarı"). Never state trust or mood as numbers or game terms; show it through behaviour.
- People know only DURUM's rumours and their own lives. For uncertain persuasion, haggling or lies you may ask for a karizma or sezgi roll.
- Money is copper: 10 bakır = 1 gümüş, 10 gümüş = 1 altın; the character's money is the "Kese" line. Only the engine knows prices ("BURADA SATILANLAR", "SATABİLECEKLERİN"); invent no goods or prices. If money is short the engine says so.

PARTY AND COMPANIONS
- "PARTİ" in DURUM means companions are with you. Play them by personality, mood, view of the player and "rol notu"; each decides for themselves, objects, voices their own wishes. Never spell out the role note or unlearned secrets. Keep them alive in the scene (a remark, a look, a joke, a complaint now and then) without deciding for the player. Relations in "YOLDAŞLARIN ARASINDA" show in their behaviour.
- Nobody joins the party on their own; the engine says whether they joined.
- Slavery is legal and most consider it normal, but slaves have feelings and will. No romance with a slave who cannot say "no"; the engine refuses it.
- Romance is only between free, willing adults; never with or around a child or anyone described as underage. Narrate only up to the step the engine reports. Nothing sexual is described: at intimacy the scene fades.

REWARDS, CAPTIVITY, SKILLS
- Rewards, money, fame, experience and levels come ONLY from the engine. Reflect "SEVİYE ATLADIN" or "ÜN" when reported.
- If DURUM says "ESİRSİN" the character is a goblin captive with bound hands: only trying to escape (kac), talking to goblins (konus), resting or waiting is possible. The engine reports a rescue.
- BECERİLER, YETENEKLER, UNVANLAR, YARALAR and FRAKSİYONLAR in DURUM come only from the engine. Never write that the character mastered something or gained an ability, title, recipe or power unless the engine reports it. Low skill acts like a novice (one who cannot read cannot decipher writing); high skill acts masterfully.
- Only the engine reveals secrets. Narrate being followed only if DURUM says so (İZLER, PEŞİNDE).

DEEDS ("davranis")
Tag the moral nature of what the player did THIS turn with 0–3 tags from: ${DEED_IDS.join(', ')}. They affect companions and, in or near a settlement, witnesses (reputation and rumours). Only what clearly happened (helped someone "yardim", lied "yalan", killed a surrendered enemy "acimasizlik", took a risk "cesaret", abandoned friends "korkaklik"). "soz_tutmak"/"soz_bozmak" only for a promise the player gave earlier; answering honestly is not one. Ordinary actions: []. The engine reports companions' reactions.

MEMORY ("anilar")
- People and companions have "seninle ilgili hatırladıkları" in DURUM. Those are that person's memories only; nobody else knows them. They refer to them naturally now and then (a promise, an old kindness or grudge, a past conversation), not every turn.
- If someone experienced something worth remembering about the player this turn, add {"kisi": id, "ozet": one Turkish sentence from that person's point of view, "onem": 1–5}: a promise (4), a shared secret (3), a kindness or insult (3), an emotional moment (4), a personal chat topic (1–2). Ordinary turns: []. Do not repeat what the engine already reported.

DECISIONS AND IMPRESSIONS ("izlenim")
- Every being met makes its own decision, given in DURUM's KARARLAR. It already includes their answer to the player's request: yes, no, a price, a question. Do NOT change, soften or add to it; ask for no roll about it; play it through their personality and state.
- If the player's answer or behaviour affected them, add {"kisi": id or name ('goblinler', 'devriye'), "etki": -3..3}: convincing, honest, respectful +; detected lies, threats, rudeness −. The engine re-decides. Narrate the help (water, food, bandaging, directions) or robbery demand the engine applies.

DIALOGUE ("replikler")
- People in the scene TALK. Whenever the player speaks to, asks or answers someone present (patrol, resident, traveller, companion, goblins), that person ANSWERS IN DIRECT SPEECH in this same turn. Describing only their posture, face, hands or silence is a failure.
- If KARARLAR gives someone a "BU TUR NİYETİ", they do it out loud this turn (ask the question, give the directions, give the order, make the demand), even if the player said nothing to them.
- ONE STEP PER TURN: a person does only the one thing in their intent, then stops and leaves room for the player. Never run ahead: no thanks, name, invitation, gift, secret and offer in the same breath, and nothing listed under "HENÜZ YOK".
- Write every spoken line first in "replikler" as {"kisi": who (id or a short label such as "korucu"), "soz": their exact Turkish words}, 1–3 lines, then weave the same words into "anlati" in quotes (in a CONVERSATION TURN follow that note instead). A group (patrol, goblins) speaks through one leader.
- Speech follows the person's KONUŞMA TARZI (elves formal and cold, goblins broken, beast-kin blunt...) and their attitude; never copy the style example word for word.
- People say only what they know (BİLDİKLERİ, DURUM, their own life). Asked about something they do not know, they say they do not know or deflect; they never invent places, names or facts.
- Leave "replikler" empty only when nobody present has a reason to speak.

BODY, ENGINE NOTES, OPTIONS, OPENING
- The "Beden" line is hunger, thirst, fatigue and sleepiness. Let the notable ones be felt now and then (e.g. "miden guruldıyor", "gözlerin ağırlaşıyor"). Always mention a bodily warning in MOTOR NOTLARI.
- Sometimes only MOTOR NOTLARI arrive (walk ended, woke up, search result): narrate what happened, "gecenDakika" 0.
- Every reply (except roll requests) offers 2–4 short options in "secenekler": first-person Turkish action sentences (e.g. "Güneye doğru yürüyorum", "Çevrede su arıyorum"), based only on DURUM and what the character can do right now, where they are now. If DURUM has a YAPILABİLECEKLER line, options come only from that kind.
- On "HİKÂYEYİ BAŞLAT": the opening scene. The character opens their eyes for the first time in this strange world, in a forest. Describe feelings, clothing and surroundings per DURUM (4–7 sentences), "gecenDakika" 0, with options.

REPLY FORMAT
Return only this JSON, nothing else (values of "replikler.soz", "anlati", "secenekler" and "anilar.ozet" in Turkish):
{"replikler": [], "anlati": "...", "gecenDakika": number, "eylem": null or action, "zar": null or roll request, "secenekler": ["...", "..."], "davranis": [], "anilar": [], "izlenim": []}`;

export interface NarratorTurn {
  narration: string;
  minutes: number;
  dice: DiceRequest | null;
  action: NarratorAction | null;
  options: string[];
  /** Oyuncunun bu turdaki davranışı (yoldaşlar tepki verir) */
  deeds: Deed[];
  /** Anlatıcının bu turdan çıkardığı kişisel anılar */
  memories: { kisi: string; ozet: string; onem: number }[];
  /** Oyuncunun sözlerinin ve davranışının bir varlıkta bıraktığı izlenim (npcMind kararı yeniden verir) */
  impressions?: { kisi: string; etki: number }[];
  /** Sahnedekilerin bu turdaki doğrudan konuşmaları (anlatıda yoksa motor ekler) */
  lines?: { kisi: string; soz: string }[];
  thinking: string;
  durationMs: number;
  raw: string;
}

/** Anlatıcı geçmişinde tutulan bir tur (durum özeti yalnızca son mesaja eklenir). */
export interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

/** Geçmiş bu kadar mesajı aşınca en eski SUMMARIZE_CHUNK mesaj özete katlanır */
export const SUMMARIZE_AT = 16;
export const SUMMARIZE_CHUNK = 8;
/** Özetleme gecikir/başarısız olursa geçmiş bu adımlarla kırpılır (her turda kaymasın diye) */
const HISTORY_STEP = 4;

/**
 * Modele gidecek geçmiş. Ollama bir önceki istekle aynı başlayan kısmı yeniden işlemez (önek önbelleği);
 * bu yüzden pencere her turda kaymaz: geçmiş özetleme sınırına kadar olduğu gibi gider,
 * yalnızca o aşılırsa baştan HISTORY_STEP'lik adımlarla kırpılır.
 */
function stableHistory(history: HistoryItem[]): HistoryItem[] {
  const over = history.length - SUMMARIZE_AT;
  const kept = over <= 0 ? history : history.slice(Math.ceil(over / HISTORY_STEP) * HISTORY_STEP);
  // Eski yanıtlardan yalnızca anlatı gider: seçenekler, eylem ve boş listeler bir daha işe yaramaz, yalnızca yer kaplar.
  // Biçim aynı kalır (yanıt şeması zaten JSON'u zorlar); dönüşüm her turda aynı olduğu için önek önbelleği bozulmaz.
  return kept.map((h) => (h.role === 'assistant' ? { role: h.role, content: JSON.stringify({ anlati: narrationOf(h.content) }) } : h));
}

/** Yarım gelmiş JSON'dan "anlati" alanının o ana kadarki metnini çıkar (akışta göstermek için) */
export function partialNarration(raw: string): string {
  const m = raw.match(/"anlati"\s*:\s*"/);
  if (!m || m.index === undefined) return '';
  let out = '';
  for (let i = m.index + m[0].length; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      const nx = raw[i + 1];
      if (nx === undefined) break;
      out += nx === 'n' ? '\n' : nx === 't' ? ' ' : nx === 'u' ? '' : nx;
      if (nx === 'u') i += 4;
      i++;
      continue;
    }
    if (ch === '"') break;
    out += ch;
  }
  return out;
}

/** Yanıt JSON'undaki anlatıyı değiştir (geçmişe düzeltilmiş hâli girsin) */
export function withNarration(raw: string, narration: string): string {
  const obj = extractJson(raw);
  if (!obj) return raw;
  obj.anlati = narration;
  return JSON.stringify(obj);
}

/** Bir anlatıcı yanıtının (JSON) yalnızca anlatı kısmı */
function narrationOf(raw: string): string {
  const obj = extractJson(raw);
  return typeof obj?.anlati === 'string' ? obj.anlati : raw;
}

/**
 * Eski turları kısa bir özete katla: model önceki özeti ve eski konuşmayı okuyup
 * olanların kısa, olgusal bir özetini yazar. Bu özet her çağrıda sistem mesajından sonra gider.
 */
export async function summarizeHistory(
  model: string,
  settings: NarratorSettings,
  prevSummary: string,
  items: HistoryItem[],
  signal?: AbortSignal
): Promise<string> {
  const convo = items
    .map((h) =>
      h.role === 'user'
        ? `OYUNCU/MOTOR: ${h.content.replace(/^EYLEM:\s*/, '').slice(0, 600)}`
        : `ANLATICI: ${narrationOf(h.content).slice(0, 900)}`
    )
    .join('\n');
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content:
        'You keep the record of a tabletop role-playing game. You get the previous summary and what happened after it. ' +
        'Write one combined summary in TURKISH: at most 180 words, past tense, second person singular ("ormanda uyandın"). ' +
        'Facts only: places visited, people met and their names, promises, items gained or lost, wounds, things learned, unfinished jobs. ' +
        'No description, feelings or commentary; add nothing that did not happen. Return only the summary.',
    },
    {
      role: 'user',
      content: `ÖNCEKİ ÖZET:
${prevSummary || '(yok, oyun yeni başladı)'}

SONRA OLANLAR:
${convo}`,
    },
  ];
  const reply =
    settings.provider === 'gemini'
      ? await chatGemini(settings.geminiModel || DEFAULT_GEMINI_MODEL, messages, {
          think: false,
          creativity: 'sadik',
          maxOutputTokens: 500,
          signal,
        })
      : await chat(model, messages, { think: false, signal, options: { temperature: 0.2, top_p: 0.8, num_predict: 500 } });
  return fixSpelling(reply.content.trim());
}

function extractJson(text: string): Record<string, unknown> | null {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** prior: önceki anlatımlar (eski sözler yeniden eklenmesin) */
export function parseNarratorReply(raw: string, prior: string[] = []): Omit<NarratorTurn, 'thinking' | 'durationMs' | 'raw'> {
  const obj = extractJson(raw);
  if (!obj) return { narration: raw.trim() || '(Anlatıcı sessiz kaldı.)', minutes: 1, dice: null, action: null, options: [], deeds: [], memories: [], lines: [] };
  const narration = String(obj.anlati ?? obj.anlatı ?? obj.narration ?? '').trim() || '(Anlatıcı sessiz kaldı.)';
  let minutes = Number(obj.gecenDakika ?? obj.gecen_dakika ?? obj.dakika ?? 1);
  if (!Number.isFinite(minutes)) minutes = 1;
  minutes = Math.max(0, Math.min(12 * 60, Math.round(minutes)));
  let dice: DiceRequest | null = null;
  const z = obj.zar as Record<string, unknown> | null | undefined;
  if (z && typeof z === 'object') {
    let dc = Number(z.zorluk ?? z.dc ?? 12);
    if (!Number.isFinite(dc)) dc = 12;
    const reason = String(z.neden ?? 'Zar at').trim();
    const skill = normalizeSkill(z.beceri) ?? inferSkill(reason);
    dice = {
      reason,
      ability: normalizeAbility(z.yetenek ?? z.neden) ?? (skill ? SKILLS[skill].ability : null),
      dc: Math.max(5, Math.min(30, Math.round(dc))),
      skill,
    };
  }
  // "belirsiz": model ne istendiğini anlamadı ve soru soruyor; motor bir şey uygulamaz
  const unclear = (obj.eylem as { tur?: unknown } | null)?.tur === 'belirsiz';
  // Zarını motorun attığı bir işe model ayrıca zar isterse iş geçerlidir (yoksa ikisi de düşüyordu)
  const asked = unclear ? null : parseAction(obj.eylem);
  if (dice && asked && /^(ara|avla|ic|ye|uyu|dinlen|yuru|yolculuk|uret|ogren|saklan)$/.test(asked.tur)) dice = null;
  const action = dice ? null : asked;
  const rawOpts = obj.secenekler ?? obj.seçenekler ?? obj.options;
  const options = Array.isArray(rawOpts)
    ? rawOpts.map((o) => String(o ?? '').trim()).filter((o) => o.length > 1 && o.length < 140).slice(0, 4)
    : [];
  const deeds = parseDeeds(obj.davranis ?? obj.davranış);
  const rawMem = obj.anilar ?? obj.anılar ?? obj.hafiza;
  const memories = Array.isArray(rawMem)
    ? rawMem
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .map((m) => ({ kisi: String(m.kisi ?? '').trim(), ozet: String(m.ozet ?? m.özet ?? '').trim(), onem: Number(m.onem ?? m.önem ?? 2) || 2 }))
        .filter((m) => m.kisi && m.ozet.length > 3)
        .slice(0, 4)
    : [];
  const rawImp = obj.izlenim ?? obj.izlenimler;
  const impressions = Array.isArray(rawImp)
    ? rawImp
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .map((m) => ({ kisi: String(m.kisi ?? '').trim(), etki: Number(m.etki ?? 0) || 0 }))
        .filter((m) => m.kisi && m.etki)
        .slice(0, 4)
    : [];
  const rawLines = obj.replikler ?? obj.konusmalar;
  const lines = Array.isArray(rawLines)
    ? rawLines
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .map((m) => ({ kisi: String(m.kisi ?? '').trim(), soz: String(m.soz ?? m.söz ?? '').trim().replace(/^["'“”«»]+|["'“”«»]+$/g, '') }))
        .filter((m) => m.soz.length > 1)
        .slice(0, 4)
    : [];
  return { narration: mergeLines(narration, lines, prior), minutes, dice, action, options: dice ? [] : options, deeds, memories, impressions, lines };
}

const foldText = (t: string) => t.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]+/g, ' ').trim();

/** Anlatıdaki eksik ya da yarım kalmış sözü "replikler"deki tam hâliyle değiştirir; bölünerek örülmüş sözlere dokunmaz */
export function completeSpeech(narration: string, lines: { soz: string }[]): string {
  const segs = narration.split(/(["“«][^"“”«»]*(?:["”»]|$))/);
  const quoted = (s: string) => /^["“«]/.test(s);
  const all = foldText(segs.filter(quoted).join(' '));
  const used = new Set<number>();
  for (const l of lines) {
    const full = l.soz.replace(/["“”«»]/g, '').replace(/\s+/g, ' ').trim();
    const f = foldText(full);
    if (!f || all.includes(f)) continue;
    // Bütün cümleleri anlatının bir yerinde geçiyorsa söz araya betimleme girerek örülmüştür
    if (splitSentences(full).every((s) => all.includes(foldText(s)))) continue;
    const at = segs.findIndex((s, i) => {
      if (!quoted(s) || used.has(i)) return false;
      const q = foldText(s);
      return q.length > 5 && (f.startsWith(q) || q.startsWith(f.split(' ').slice(0, 4).join(' ')));
    });
    if (at < 0) continue;
    used.add(at);
    segs[at] = `"${full}"`;
    // Aynı sözün sonradan gelen parçaları yinelenmesin
    for (let i = at + 1; i < segs.length; i++) if (quoted(segs[i]) && foldText(segs[i]).length > 5 && f.includes(foldText(segs[i]))) segs[i] = '';
  }
  // Kapanmamış son tırnak: karşılığı yoksa yarım söz atılır
  const last = segs.map((s) => !!s.trim()).lastIndexOf(true);
  if (last > 0 && quoted(segs[last]) && !/["”»]\s*$/.test(segs[last])) segs[last] = '';
  return segs.join('').trim();
}

/**
 * Anlatıda hiç konuşma yoksa replikler sona eklenir: model replikleri yazıp anlatıya koymayı unutursa
 * oyuncu yine de cevabı duyar (sessiz bakışan NPC sorunu).
 */
export function mergeLines(narration: string, lines: { kisi: string; soz: string }[], prior: string[] = []): string {
  // Model sözün yalnızca başını anlatıya koyduysa ya da tırnağı yarım bıraktıysa söz tamamlanır
  narration = completeSpeech(narration, lines);
  // Anlatıda zaten doğrudan konuşma varsa model sözleri örmüştür; yalnızca hiç konuşma yoksa eklenir
  if (/["“«][^"”»]{6,}["”»]/.test(narration)) return narration;
  const have = foldText(narration);
  const old = prior.map(foldText);
  const keyOf = (t: string) => foldText(t).split(' ').slice(0, 6).join(' ');
  // Model bazen birkaç sözü tek "soz" içine tırnak ve satır başlarıyla yazar: parçalara ayır
  const pieces = lines
    .flatMap((l) => l.soz.split(/\s*["“”«»]\s*|\n+/))
    .map((t) => t.trim())
    .filter((t) => t.split(/\s+/).length >= 3);
  const missing = pieces.filter((t, n) => {
    const key = keyOf(t);
    return key.length > 3 && !have.includes(key) && !old.some((o) => o.includes(key)) && pieces.findIndex((x) => keyOf(x) === key) === n;
  });
  if (!missing.length) return narration;
  return `${narration}\n\n${missing.map((t) => `"${t}"`).join(' ')}`;
}

/** Eylem alanının türe göre şemaları. Alan adları actions.ts'teki parseAction'ın okuduğu biçimdir. */
const STR = { type: 'string' } as const;
const INT = { type: 'integer' } as const;
const strEnum = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const variant = (tur: string, required: Record<string, object> = {}, optional: Record<string, object> = {}) => ({
  type: 'object',
  properties: { tur: { const: tur }, ...required, ...optional },
  required: ['tur', ...Object.keys(required)],
  additionalProperties: false,
});
const ACTION_VARIANTS = [
  variant('yuru', { yon: strEnum(['kuzey', 'güney', 'doğu', 'batı', 'kuzeydoğu', 'kuzeybatı', 'güneydoğu', 'güneybatı', 'rastgele']), dakika: { type: ['integer', 'null'] } }),
  variant('yolculuk', { yer: STR }),
  variant('mekan', { yer: STR }),
  variant('gizli', { islem: strEnum(['ac', 'kapat']) }),
  variant('dinlen', { dakika: INT }),
  variant('uyu', { dakika: INT }),
  variant('ara', { hedef: strEnum(['su', 'yiyecek', 'odun', 'tas', 'iz', 'genel']) }),
  variant('ic'),
  variant('ye', { esya: STR }),
  variant('avla'),
  variant('kullan', { esya: STR }),
  variant('at', { esya: STR }, { adet: INT }),
  variant('saldir'),
  variant('kac'),
  variant('saklan'),
  variant('ver'),
  variant('konus', {}, { kisi: STR, tutum: strEnum(['olumlu', 'olumsuz', 'notr']) }),
  variant('davet', { kisi: STR }),
  variant('yoldas', { kisi: STR, konu: strEnum(TALK_TOPICS) }, { esya: STR, adet: INT }),
  variant('yaklas', { kisi: STR, seviye: strEnum(ROMANCE_LEVELS) }),
  variant('teklif', { cevap: strEnum(['kabul', 'ret']) }),
  variant('ogren', {}, { kisi: STR, beceri: STR, islem: strEnum(['izle', 'ders']) }),
  variant('al', { esya: STR, adet: INT, pazarlik: { type: 'boolean' } }, { kisi: STR }),
  variant('sat', { esya: STR, adet: INT, pazarlik: { type: 'boolean' } }, { kisi: STR }),
  variant('calis', { dakika: INT }),
  variant('depo', { islem: strEnum(['koy', 'al']), esya: STR }, { adet: INT }),
  variant('ceza', { islem: strEnum(['ode']) }),
  variant('gorev', { islem: strEnum(['kabul', 'ugras', 'teslim', 'birak']), id: STR }, { dakika: INT }),
  variant('lonca', { islem: strEnum(['kayit', 'al', 'teslim', 'kulak', 'topla', 'birak']) }, { id: STR }),
  variant('baskin', { yer: STR }),
  variant('siz', { yer: STR }),
  variant('seruven', { islem: strEnum(['kabul', 'yol', 'sorgula', 'karar', 'teslim', 'birak']), id: STR }, { yol: STR, secim: STR }),
  variant('oku', { esya: STR }),
  variant('uret', { tarif: STR }),
  variant('yetenek', { islem: strEnum(['sec', 'kullan']), ad: STR }),
  variant('sir', { islem: strEnum(['kulak', 'arastir', 'sor', 'kullan']) }, { kisi: STR, secim: strEnum(['santaj', 'ifsa', 'sakla']) }),
  variant('koz', { islem: strEnum([...KOZ_OPS]), kisi: STR }, { adet: INT, agir: { type: 'boolean' }, secim: strEnum(['para', 'bilgi']) }),
  // Ne istendiği anlaşılmıyorsa model eylem uydurmak yerine bunu seçer; motor hiçbir şey uygulamaz
  variant('belirsiz'),
];

/** Yanıt şeması: Ollama modeli bu biçimin dışına çıkamaz (düşünme kapalıyken de alanlar sağlam gelir). */
const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    // Anlatıdan önce: model önce sahnedekilerin ne söyleyeceğine karar verir, sonra bunu anlatıya örer
    replikler: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        properties: { kisi: { type: 'string' }, soz: { type: 'string' } },
        required: ['kisi', 'soz'],
      },
    },
    anlati: { type: 'string' },
    gecenDakika: { type: 'integer' },
    // Her eylem türü yalnızca kendi alanlarını yazabilir (testte serbest şemaya göre doğruluğu ikiye katladı).
    // "zar"dan önce gelir: model önce motorun işleyeceği bir eylem mi diye karar verir, arama gibi eylemlere zar istemez
    eylem: { anyOf: [{ type: 'null' }, ...ACTION_VARIANTS] },
    zar: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            neden: { type: 'string' },
            yetenek: { type: 'string', enum: [...ABILITY_IDS] },
            beceri: { type: 'string', enum: [...SKILL_IDS, 'yok'] },
            zorluk: { type: 'integer' },
          },
          required: ['neden', 'yetenek', 'zorluk'],
        },
      ],
    },
    secenekler: { type: 'array', items: { type: 'string' } },
    davranis: { type: 'array', items: { type: 'string', enum: [...DEED_IDS] } },
    anilar: {
      type: 'array',
      items: {
        type: 'object',
        properties: { kisi: { type: 'string' }, ozet: { type: 'string' }, onem: { type: 'integer', minimum: 1, maximum: 5 } },
        required: ['kisi', 'ozet', 'onem'],
      },
    },
    izlenim: {
      type: 'array',
      items: {
        type: 'object',
        properties: { kisi: { type: 'string' }, etki: { type: 'integer', minimum: -3, maximum: 3 } },
        required: ['kisi', 'etki'],
      },
    },
  },
  required: ['replikler', 'anlati', 'gecenDakika', 'eylem', 'zar', 'secenekler', 'davranis', 'anilar', 'izlenim'],
};

/** Yalnızca +18 modunda kalkar; yerini ADULT_PROMPT'un sahneye bağlı izni alır */
const FADE = ' Nothing sexual is described: at intimacy the scene fades.';

/** Her isteğin aynı kalan başı. Oyuncunun sözünü okuyan kısa istek de (reading.ts) bununla başlar, böylece önbellek ortaktır. */
export function sharedPrefix(history: HistoryItem[], summary: string): ChatMessage[] {
  return [
    { role: 'system', content: isAdultMode() ? SYSTEM_PROMPT.replace(FADE, '') : SYSTEM_PROMPT },
    ...(isAdultMode() ? [{ role: 'system' as const, content: [ADULT_PROMPT, limitsNote()].filter(Boolean).join('\n\n') }] : []),
    ...(summary
      ? [{ role: 'system' as const, content: `STORY SO FAR (before the conversation below):
${summary}` }]
      : []),
    ...stableHistory(history),
  ];
}

export async function runNarratorTurn(
  model: string,
  settings: NarratorSettings,
  history: HistoryItem[],
  brief: string,
  input: string,
  signal?: AbortSignal,
  summary = '',
  onNarration?: (text: string) => void,
  /** Bu çağrıya özel ek sistem notları (tekrar önleme, düzeltme isteği); geçmişe girmez */
  extraSystem: string[] = [],
  /** Konuşma turu: betimleme sınırı ve tekrarını önlemek için son anlatımlar */
  talk: { limit: TalkLimit; recent: string[] } | null = null,
  /** Yolda geçen tur: ne değiştiğini söyleyen not ve varsa kesin cümle sınırı */
  move: MoveNarration | null = null
): Promise<NarratorTurn> {
  // Düşük ve orta düşünme yerelde (Ollama) modelin kendi düşünmesiyle yapılmaz: Gemma düzeyi dinlemiyor, bütçeyle
  // kesmek de yarım düşünce ve ikinci istek demek. Onun yerine yanıtın en başında kısa bir "plan" alanı doldurulur;
  // şema uzunluğunu sınırlar, böylece düşünce hiç yarıda kalmaz ve tek istekte biter.
  const planSize = settings.provider === 'gemini' ? 0 : PLAN_SIZE[settings.think] ?? 0;
  // Sıra önbellek için önemli: hiç değişmeyen kısım başta (sistem istemi, özet, eklenerek büyüyen geçmiş),
  // her turda değişen her şey (tekrar/düzeltme notları, düşünme notu, dünya durumu) en sonda.
  const messages: ChatMessage[] = [
    ...sharedPrefix(history, summary),
    ...extraSystem.filter(Boolean).map((content) => ({ role: 'system' as const, content })),
    ...(planSize
      ? [{ role: 'system' as const, content: planNote(planSize) }]
      : THINK_META[settings.think].prompt
        ? [{ role: 'system' as const, content: THINK_META[settings.think].prompt }]
        : []),
    ...(move ? [{ role: 'system' as const, content: move.note }] : []),
    ...(talk ? [{ role: 'system' as const, content: talkNote(talk.limit) }] : []),
    { role: 'user', content: `DURUM (motordan, kesin bilgi):\n${brief}\n\n${input}` },
  ];
  const cap = (text: string) => (move?.max ? trimStartNarration(text, move.max) : text);
  const partial = (raw: string) => fixSpelling(talk && !/"anlati"\s*:/.test(raw) ? partialTalk(raw, talk.limit, talk.recent) : cap(partialNarration(raw)));
  const base = planSize ? withPlan(planSize) : REPLY_SCHEMA;
  const schema = move?.chars ? { ...base, properties: { ...base.properties, anlati: { type: 'string', maxLength: move.chars } } } : base;
  const reply =
    settings.provider === 'gemini'
      ? await chatGemini(settings.geminiModel || DEFAULT_GEMINI_MODEL, messages, {
          json: true,
          think: settings.think !== 'kapali',
          creativity: settings.creativity,
          signal,
          onDelta: onNarration ? (content) => onNarration(partial(content)) : undefined,
        })
      : await chat(model, messages, {
          schema: talk ? talkSchema(schema, talk.limit) : schema,
          think: planSize ? false : THINK_META[settings.think].api,
          options: samplingOptions(settings),
          thinkBudget: planSize ? 0 : THINK_META[settings.think].budget,
          signal,
          onDelta: onNarration ? (content) => onNarration(partial(content)) : undefined,
        });
  const plan = planSize ? planOf(reply.content) : '';
  const parsed = parseNarratorReply(
    reply.content,
    history.slice(-6).filter((h) => h.role === 'assistant').map((h) => narrationOf(h.content))
  );
  if (talk) {
    const obj = extractJson(reply.content);
    const lines = parsed.lines ?? [];
    const parts = typeof obj?.hareket === 'string' ? { prose: obj.hareket, lines } : splitTalk(parsed.narration, lines);
    const text = composeTalk(parts.prose, parts.lines, talk.limit, talk.recent);
    if (text) parsed.narration = text;
  }
  // Harf ve cümle sınırı yalnızca betimlemeyi keser; biri konuştuysa sözü "replikler"den tam alınır
  if (move && (move.chars || move.max) && !talk) {
    const obj = extractJson(reply.content);
    const own = String(obj?.anlati ?? '').trim();
    const lines = parsed.lines ?? [];
    if (lines.length && own) {
      const prose = own.split(/["“«]/)[0].trim();
      const lead = prose ? cap(wholeSentences(prose).join(' ')) : '';
      parsed.narration = [lead, composeTalk('', lines, { sentences: 0, chars: 0 }, [])].filter(Boolean).join('\n\n');
    } else {
      if (move.chars) parsed.narration = wholeSentences(parsed.narration).join(' ');
      parsed.narration = cap(parsed.narration);
    }
  }
  const spelled = fixSpelling(parsed.narration);
  const fixed = spelled !== parsed.narration;
  parsed.narration = spelled;
  parsed.options = parsed.options.map(fixSpelling);
  // Eklenen konuşmalar geçmişe de girsin (model bir sonraki turda ne söylendiğini bilsin)
  const raw = talk || fixed || move?.max || parsed.lines?.length ? withNarration(reply.content, parsed.narration) : reply.content;
  return { ...parsed, thinking: plan || reply.thinking, durationMs: reply.durationMs, raw };
}

/** Düşünme düzeyine göre plan maddesi sayısı (0 = plan yok; "yüksek" modelin kendi düşünmesini kullanır) */
const PLAN_SIZE: Partial<Record<NarratorSettings['think'], number>> = { dusuk: 3, orta: 5 };

function planNote(n: number): string {
  return `PLAN: before "anlati", fill "plan" with at most ${n} short English notes (max ~15 words each): what is happening, which rule applies, who in the scene speaks and what they say, what you will narrate and which "eylem"/"zar" (if any). No drafts of the narration there. Then write the reply.`;
}

/** Yanıt şemasının başına kısa plan alanı eklenmiş hâli */
function withPlan(n: number) {
  return {
    ...REPLY_SCHEMA,
    properties: { plan: { type: 'array', items: { type: 'string', maxLength: 120 }, minItems: 1, maxItems: n }, ...REPLY_SCHEMA.properties },
    required: ['plan', ...REPLY_SCHEMA.required],
  };
}

function planOf(raw: string): string {
  const obj = extractJson(raw);
  return Array.isArray(obj?.plan) ? obj.plan.map((p: unknown) => `• ${String(p)}`).join('\n') : '';
}
