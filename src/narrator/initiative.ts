import { drawByNature, type Choice, type Motive, type Situation, type Traits } from './decision';
import { plain } from './intent';
import { chat, type ChatMessage } from './ollama';

/**
 * Kendi kararı: başka bir işi olmayan karakter turu boş geçirmez.
 *
 * Yapay zeka kişinin huyuna ve ortama göre yapabileceği üç şey önerir. Motor olamayacakları eler, kalanları
 * karar kuralıyla (decision.ts) tartar ve ağırlıklı zar atar: kişiye uyan daha sık çıkar, ama hep aynısı çıkmaz.
 * Kimin ne zaman karar vereceğini npcMind.ts söyler (initiativeFor); süren bir sahne adımı varken bu hiç çalışmaz.
 */

export const ACT_KINDS = ['sor', 'anlat', 'oner', 'is', 'iste', 'uyar', 'karsi', 'git'] as const;
export type ActKind = (typeof ACT_KINDS)[number];

/** Seçeneğin türü hangi güdülerle tartılır (öneren modelin yazdığı nedene eklenir) */
const DRIVE: Record<ActKind, Motive[]> = {
  sor: ['ilgi'],
  anlat: ['yakinlik', 'dogru'],
  oner: ['yakinlik', 'ihtiyac'],
  is: ['is'],
  iste: ['kazanc'],
  uyar: ['tehlike', 'ihtiyac'],
  karsi: ['hakaret', 'meydan'],
  git: ['kusku', 'tehlike'],
};
const MEANING: Record<ActKind, string> = {
  sor: 'asks the player something specific',
  anlat: 'tells a small thing about their own life, work or opinion',
  oner: 'proposes something to do now, together',
  is: 'does something of their own with what is at hand',
  iste: 'asks the player for a small favour',
  uyar: 'warns about something in the surroundings, or objects',
  karsi: 'pushes back, teases or shows displeasure',
  git: 'takes their leave and goes on their way',
};
const FELT = ['ilgi', 'yakinlik', 'ihtiyac', 'dogru', 'is', 'kazanc', 'tehlike', 'kusku', 'hakaret', 'meydan'] as const satisfies readonly Motive[];

export interface Act {
  kind: ActKind;
  text: string;
  why: Motive;
}

export interface ActorSheet {
  id: string;
  name: string;
  /** Kim olduğu, huyu, hâli, oyuncuya bakışı (tek satır) */
  person: string;
  /** Nerede, ne zaman */
  scene: string;
  /** Oyuncunun bu tur söylediği */
  said: string;
  traits: Traits;
  situation: Situation;
  canLeave: boolean;
  /** Son yaptıkları (yinelenmesin) */
  recent: string[];
  /** Söz etmesi yasak yer adları: oyuncu bilmiyor */
  hidden: string[];
}

export function actRequest(prefix: ChatMessage[], a: ActorSheet): { messages: ChatMessage[]; schema: object } {
  const kinds = ACT_KINDS.filter((k) => k !== 'git' || a.canLeave);
  return {
    messages: [
      ...prefix,
      {
        role: 'user',
        content: `OPTIONS ONLY, do not narrate. What could ${a.name} do or say right now, on their own initiative? Give 3 clearly different options that fit THIS person and THIS place, in Turkish, each one short concrete sentence in third person (max 14 words), like a stage direction.
Person: ${a.person}
Scene: ${a.scene}
${a.said ? `The player just said or did: "${a.said}"\n` : 'The player said nothing to them.\n'}${a.recent.length ? `Already done, choose something else: ${a.recent.join(' / ')}\n` : ''}tur: ${kinds.map((k) => `${k} = ${MEANING[k]}`).join('; ')}
neden = what drives them: ilgi curiosity, yakinlik closeness, ihtiyac pity, dogru honesty, is own duty, kazanc gain, tehlike fear, kusku distrust, hakaret hurt pride, meydan boldness.
Never: giving or taking items or money, attacking, touching the player, travelling, deciding for the player, inventing people, places or events.`,
      },
    ],
    schema: {
      type: 'object',
      properties: {
        secenekler: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: {
            type: 'object',
            properties: { tur: { type: 'string', enum: kinds }, ne: { type: 'string', maxLength: 130 }, neden: { type: 'string', enum: [...FELT] } },
            required: ['tur', 'ne', 'neden'],
          },
        },
      },
      required: ['secenekler'],
    },
  };
}

/** Motorun karşılığı olmayan işler: eşya ve para el değiştirmez, kimse saldırmaz, yola çıkılmaz, oyuncu adına karar verilmez */
const IMPOSSIBLE =
  /\b(saldir|oldur|bicakla|yumruk|vurur|cal(ar|iyor)\b|soy(ar|uyor)\b|uzat|hediye|ikram|sun(ar|uyor)\b|para|altin|gumus|bakir|kesesi|op(er|uyor|ucuk)|saril|dokun|elini tut|goturur|gotur(ur|uyor|mey)|pesinden|kilometre|\d)|\b(su|ekmek|yemek|silah|kilic|hancer|matara|erzak|azik)\w* (ver|birak)|\boyuncu(nun)? (kabul|karar|soyle|cevap)/;

/** Modelin önerileri: bozuk, olamaz, yinelenen ya da kişiye kapalı olanlar atılır */
export function possibleActs(raw: string, a: Pick<ActorSheet, 'canLeave' | 'recent' | 'hidden'>): Act[] {
  let list: { tur?: string; ne?: string; neden?: string }[];
  try {
    list = (JSON.parse(raw) as { secenekler?: typeof list }).secenekler ?? [];
  } catch {
    return [];
  }
  const out: Act[] = [];
  const seen = new Set(a.recent.map(plain));
  for (const o of Array.isArray(list) ? list : []) {
    const kind = o?.tur as ActKind;
    const text = String(o?.ne ?? '').trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '');
    const s = plain(text);
    if (!ACT_KINDS.includes(kind) || (kind === 'git' && !a.canLeave) || s.length < 8 || seen.has(s)) continue;
    if (IMPOSSIBLE.test(s) || a.hidden.some((h) => s.includes(plain(h)))) continue;
    seen.add(s);
    out.push({ kind, text, why: (FELT as readonly string[]).includes(o.neden ?? '') ? (o.neden as Motive) : DRIVE[kind][0] });
  }
  return out;
}

/** Kişiliğe göre ağırlıklı zar */
export function chooseAct(acts: Act[], a: Pick<ActorSheet, 'traits' | 'situation'>, rand: () => number = Math.random): { act: Act; why: string } | null {
  if (!acts.length) return null;
  const choices: Choice[] = acts.map((x, i) => ({ id: String(i), reasons: [...new Set([x.why, ...DRIVE[x.kind]])] }));
  const v = drawByNature(a.traits, a.situation, choices, rand);
  return { act: acts[Number(v.id)], why: v.why };
}

/** Yanıt gelmezse ya da üç öneri de olamazsa null: kişi eski tutumuyla konuşur */
export async function proposeAct(a: ActorSheet, model: string, prefix: ChatMessage[], signal?: AbortSignal): Promise<{ act: Act; why: string } | null> {
  const { messages, schema } = actRequest(prefix, a);
  try {
    const r = await chat(model, messages, { schema, think: false, signal, options: { temperature: 0.8, num_predict: 260 } });
    return chooseAct(possibleActs(r.content, a), a);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return null;
  }
}
