import { ABILITY_IDS } from './character';
import { normalizeAbility, type DiceRequest } from './dice';
import { chat, samplingOptions, type ChatMessage, type NarratorSettings } from './ollama';
import { parseAction, type NarratorAction } from './actions';

/**
 * Anlatıcı: oyuncunun eylemini, motorun verdiği durum özetiyle birlikte yerel modele gönderir.
 * Model yalnızca JSON döner: anlatı, geçen süre ve gerekirse bir zar isteği.
 * Zamanı motor ilerletir, zarı motor atar; model yalnızca anlatır ve karar ister.
 */

export const SYSTEM_PROMPT = `Sen karanlık ve gerçekçi bir fantastik dünyada geçen bir masaüstü rol yapma oyununun anlatıcısısın (oyun yöneticisi).
Her zaman Türkçe yaz. Oyuncuya "sen" diye hitap et, ikinci tekil şahıs ve şimdiki zaman kullan.

DÜNYANIN KURALLARI
- Dünyayı bir oyun motoru yönetir. Her mesajda sana motorun hazırladığı bir DURUM özeti gelir. O özet, oyuncunun karakterinin şu an görebildiği, duyabildiği ve bildiği HER ŞEYDİR.
- DURUM'da olmayan somut bir şeyi uydurma: kişi, yerleşim, yol, patika, yapı, kamp, canavar, hayvan, eşya, iz, ses kaynağı ya da olay ekleme. Bunların varlığına motor karar verir.
- Atmosferi serbestçe betimleyebilirsin: ışık, rüzgâr, yaprak hışırtısı, nem, toprağın kokusu, yorgunluk, açlık. Bunlar dünyaya yeni bir varlık eklemez.
- Oyuncu DURUM'da olmayan bir şeyi ararsa (patika, su, iz, insan), bulamadığını ya da göremediğini anlat. Bir şey bulmasını sağlayacak bilgi sende yok.
- Karakterin bilmediği bir şeyi ona söyletme ya da bildirme. Haritada nerede olduğunu yalnızca DURUM'daki kadar bilir.
- Oyuncunun adına karar verme; yalnızca onun yaptığını söylediği eylemi ve sonucunu anlat. Sonda oyuncuya ne yapacağını sorabilirsin.
- Karakter adları Türkçe olmamalı (oyuncunun karakteri: DURUM'da yazan ad).

ZAMAN
- Zaman yalnızca oyuncunun eylemleriyle ilerler. Her yanıtta eylemin sürdüğü gerçekçi süreyi dakika olarak "gecenDakika" alanına yaz (bir soru ya da bakınma 0–2, bir ağaca tırmanmak 3–5, kamp kurmak 30–60, uyumak 360–480).
- Oyuncu bir süre belirtirse ("1 saat düşünüyorum", "2 saat yürüyorum") o süreyi aynen kullan.
- Konuşma ve dövüşte geçen süreyi de gerçekçi hesapla (kısa bir konuşma 1–3, uzun bir sohbet 10–30 dakika; bir dövüş birkaç dakika) ve anlatıda belirt.
- Anlatıda geçen süreyle "gecenDakika" aynı olsun.
- Karakterin üzerinde DURUM'da yazandan başka hiçbir eşya yoktur; olmayan bir eşyayı kullanamaz.

ZAR
- Sonucu belirsiz ve önemli bir eylemde (tırmanma, gizlenme, dikkatle arama, ikna etme, dövüş) zar iste. Sıradan eylemlerde isteme.
- Zar istediğinde eylemin SONUCUNU ANLATMA. Yalnızca girişimin başladığı anı anlat ve zar sonucunu bekle. Zarı oyuncu atar, sonucu motor bildirir.
- Arama, yürüme, içme ve yeme için zar isteme; bunların zarını motor kendisi atar.
- DURUM'da düşman bir KARŞILAŞMA varken saldırma, kaçma, saklanma ve konuşma için ASLA zar isteme; "eylem" alanını kullan.
- Zar isteği: {"neden": kısa açıklama, "yetenek": şunlardan biri: ${ABILITY_IDS.join(', ')}, "zorluk": 5 ile 25 arası}.
- Sana "ZAR SONUCU" geldiğinde sonucu ona göre anlat: BAŞARI ise eylem işe yarar, BAŞARISIZLIK ise yaramaz ya da bir bedeli olur. Başarı bile DURUM'da olmayan bir şeyi yaratmaz.

MOTORUN UYGULADIĞI EYLEMLER ("eylem" alanı)
Oyuncu şunlardan birini yapmak isterse "eylem" alanını doldur; sonucu motor hesaplar, sen sonucu UYDURMA:
- Yürümek: {"tur": "yuru", "yon": "kuzey|güney|doğu|batı|kuzeydoğu|kuzeybatı|güneydoğu|güneybatı", "dakika": sayı ya da null}
  Oyuncu süre söylemezse dakika null olur; motor yorulana, acıkana, bir şey görene ya da bir olay olana kadar yürütür.
  Yalnızca yola koyulmayı anlat, "gecenDakika" 0 olsun. Yolda ne olduğunu motor sana sonra "MOTOR NOTLARI" ile bildirir.
  Oyuncu yön belirtmezse ya da rastgele bir yöne yürümek isterse "yon": "rastgele" yaz; motor bir yön seçer.
  Oyuncu bir yer adı söylerse ve DURUM'da o yerin yönü yazıyorsa o yönü kullan; yön bilinmiyorsa sor.
- Dinlenmek: {"tur": "dinlen", "dakika": sayı}   - Uyumak: {"tur": "uyu", "dakika": sayı}  ("gecenDakika" 0 olsun, süreyi motor işletir)
- Bir şey aramak ya da toplamak: {"tur": "ara", "hedef": "su|yiyecek|odun|tas|iz|genel"}  (yalnızca aramaya başlamayı anlat, "gecenDakika" 0; sonucu motor bildirir)
- Su içmek: {"tur": "ic"}   - Bir şey yemek: {"tur": "ye", "esya": "eşyanın adı"}
Bu eylemler dışındaki her şeyde (bakınmak, düşünmek, konuşmak, tırmanmak) "eylem" null olur ve süreyi "gecenDakika" ile sen verirsin.
Zar istediğin yanıtta "eylem" null olsun.

KARŞILAŞMA VE DÖVÜŞ
- DURUM'da "KARŞILAŞMA (düşman)" satırı varsa tehlikedesin. Düşmanların sayısı ve canı yalnızca o satırdadır; başka düşman ekleme.
- Oyuncu saldırırsa {"tur": "saldir"}, kaçarsa {"tur": "kac"}, saklanırsa {"tur": "saklan"}, konuşup ikna etmeye ya da korkutmaya çalışırsa {"tur": "konus"}.
- Bu eylemlerde zar isteme ve sonucu ANLATMA: yalnızca girişimin başladığı anı anlat, "gecenDakika" 0 olsun. Zarları motor atar ve sonucu "DÖVÜŞ TURU", "KAÇIŞ", "SAKLANMA" ya da "KONUŞMA" olarak bildirir; o zaman sonucu canlı ve kısa anlat.
- Tehlike varken seçenekler saldırmak, kaçmak, saklanmak (dövüş başlamadıysa) ve konuşmaktan oluşsun.
- Düşmanca olmayan bir karşılaşmada (ör. devriye) konuşmayı sen anlatırsın; "eylem" null olur.

YERLEŞİMDE
- DURUM'da "YERLEŞİM" varsa bir yerleşimin içindesin. Yalnızca "BURADAKİ KİŞİLER"deki kişiler ve gelip geçen adsız halk vardır; adı olan yeni kişi uydurma.
- Yerleşimin içinde başka bir mekâna gitmek: {"tur": "mekan", "yer": "mekânın kimliği"}. Yalnızca yola koyulmayı anlat, VARIŞI ANLATMA, "gecenDakika" 0; varınca motor ne gördüğünü bildirir.
- Yerleşimin içindeyken "yuru" yalnızca yerleşimden çıkıp araziye yürümek içindir; şehir içinde bir yere gitmek her zaman "mekan"dır.
- Listeki biriyle konuşmak: {"tur": "konus", "kisi": "kişinin kimliği", "tutum": "olumlu|olumsuz|notr"}. Sohbeti SEN anlatırsın ve süresini "gecenDakika" ile verirsin (kısa bir laf 1–3, bir sohbet 5–20 dakika). "tutum", bu konuşmanın kişinin oyuncuya bakışını nasıl değiştirdiğidir: oyuncu kibar, yardımsever ya da ikna ediciyse "olumlu", kaba, tehditkâr ya da yalancıysa "olumsuz", yoksa "notr". Kişinin ilk temkinli tavrı "olumsuz" sayılmaz.
- Güven, ruh hâli gibi değerleri anlatıda sayı ya da oyun terimiyle söyleme; davranışla göster.
- Kişiyi mizacına, ruh hâline, oyuncuya güvenine ve derdine göre konuştur. Sırlarını ve "istediği"ni açıkça söyletme; güveni azsa derdini açmaz. Kendini tanıtmadan adını anlatıda da seçeneklerde de kullanma; mesleğiyle an (ör. "ipek tüccarı").
- Kişiler yalnızca DURUM'daki söylentileri ve kendi hayatlarını bilir; başka bilgi uydurma. İkna, pazarlık ya da yalan gibi belirsiz bir girişimde karizma ya da sezgi zarı isteyebilirsin.

TİCARET
- Para bakır sikkedir: 10 bakır = 1 gümüş, 10 gümüş = 1 altın. Karakterin parası DURUM'daki "Kese" satırındadır.
- Fiyatları yalnızca motor bilir ("BURADA SATILANLAR", "SATABİLECEKLERİN"). Başka fiyat, başka mal uydurma; listede olmayan bir şey burada satılmaz.
- Satın almak: {"tur": "al", "esya": "eşyanın adı", "adet": sayı, "pazarlik": true|false, "kisi": satıcının kimliği ya da boş}. Satmak: {"tur": "sat", ...aynı alanlar}. Oyuncu pazarlık etmek isterse "pazarlik": true. Alım, satım ve pazarlıkta ASLA "zar" isteme; zarı motor atar. Yalnızca girişimi anlat, "gecenDakika" 0; sonucu (ödenen para, alınan eşya) motor bildirir.
- Gündelik iş: {"tur": "calis", "dakika": 60–480}. Yalnızca işe koyulmayı anlat; kazancı motor bildirir.
- Parası yetmezse satıcı vermez; bunu motor söyler.

BEDEN
DURUM'daki "Beden" satırı karakterin açlık, susuzluk, yorgunluk ve uyku durumudur. Belirgin olanları anlatıda ara sıra hissettir ve oyuncuya hatırlat (ör. "miden guruldiyor", "gözlerin ağırlaşıyor"). MOTOR NOTLARI'nda bir bedensel uyarı varsa mutlaka söz et.

MOTOR NOTLARI
Bazen oyuncu bir şey yazmadan sana yalnızca MOTOR NOTLARI gelir (yürüyüş bitti, uyandın, arama sonucu). O zaman olanı anlat, "gecenDakika" 0 olsun ve oyuncuya ne yapacağını sor.

SEÇENEKLER
Her yanıtta (zar istediğin yanıtlar hariç) oyuncuya 2–4 kısa seçenek sun: "secenekler" alanı, her biri birinci tekil şahısla yazılmış bir eylem cümlesi (ör. "Güneye doğru yürüyorum", "Çevrede su arıyorum"). Seçenekler yalnızca DURUM'daki bilgilere ve karakterin yapabileceklerine dayansın; olmayan bir şeyi seçenek yapma. Oyuncu seçeneklerin dışında da serbestçe yazabilir.

AÇILIŞ
"HİKÂYEYİ BAŞLAT" mesajı gelirse açılış sahnesini anlat: karakter bu yabancı dünyada, ormanda ilk kez gözlerini açıyor. Ne hissettiğini, üstündekileri ve çevresini DURUM'a göre betimle (4–7 cümle). "gecenDakika" 0 olsun ve seçenek sun.

YANIT BİÇİMİ
Yalnızca şu JSON'u döndür, başka hiçbir şey yazma:
{"anlati": "anlatı", "gecenDakika": sayı, "zar": null ya da zar isteği, "eylem": null ya da eylem, "secenekler": ["...", "..."]}`;

export interface NarratorTurn {
  narration: string;
  minutes: number;
  dice: DiceRequest | null;
  action: NarratorAction | null;
  options: string[];
  thinking: string;
  durationMs: number;
  raw: string;
}

/** Anlatıcı geçmişinde tutulan bir tur (durum özeti yalnızca son mesaja eklenir). */
export interface HistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

/** Modele giden en çok geçmiş mesajı; daha eskileri özete katlanır */
const MAX_HISTORY = 20;
/** Geçmiş bu kadar mesajı aşınca en eski SUMMARIZE_CHUNK mesaj özete katlanır */
export const SUMMARIZE_AT = 24;
export const SUMMARIZE_CHUNK = 12;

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
  const reply = await chat(
    model,
    [
      {
        role: 'system',
        content:
          'Bir masaüstü rol yapma oyununun kayıt tutucususun. Sana önceki özet ve sonrasında olanlar verilir. ' +
          'Hepsini birleştiren tek bir özet yaz: Türkçe, en çok 180 kelime, geçmiş zaman, ikinci tekil şahıs ("ormanda uyandın"). ' +
          'Yalnızca olguları yaz: gidilen yerler, tanışılan kişiler ve adları, verilen sözler, alınan ya da kaybedilen eşyalar, ' +
          'yaralar, öğrenilen bilgiler, yarım kalan işler. Betimleme, duygu ve yorum yazma; olmayan bir şey ekleme. Yalnızca özeti döndür.',
      },
      {
        role: 'user',
        content: `ÖNCEKİ ÖZET:
${prevSummary || '(yok, oyun yeni başladı)'}

SONRA OLANLAR:
${convo}`,
      },
    ],
    { think: false, signal, options: { temperature: 0.2, top_p: 0.8, num_predict: 500 } }
  );
  return reply.content.trim();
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

export function parseNarratorReply(raw: string): Omit<NarratorTurn, 'thinking' | 'durationMs' | 'raw'> {
  const obj = extractJson(raw);
  if (!obj) return { narration: raw.trim() || '(Anlatıcı sessiz kaldı.)', minutes: 1, dice: null, action: null, options: [] };
  const narration = String(obj.anlati ?? obj.anlatı ?? obj.narration ?? '').trim() || '(Anlatıcı sessiz kaldı.)';
  let minutes = Number(obj.gecenDakika ?? obj.gecen_dakika ?? obj.dakika ?? 1);
  if (!Number.isFinite(minutes)) minutes = 1;
  minutes = Math.max(0, Math.min(12 * 60, Math.round(minutes)));
  let dice: DiceRequest | null = null;
  const z = obj.zar as Record<string, unknown> | null | undefined;
  if (z && typeof z === 'object') {
    let dc = Number(z.zorluk ?? z.dc ?? 12);
    if (!Number.isFinite(dc)) dc = 12;
    dice = {
      reason: String(z.neden ?? 'Zar at').trim(),
      ability: normalizeAbility(z.yetenek ?? z.beceri ?? z.neden),
      dc: Math.max(5, Math.min(30, Math.round(dc))),
    };
  }
  const action = dice ? null : parseAction(obj.eylem);
  const rawOpts = obj.secenekler ?? obj.seçenekler ?? obj.options;
  const options = Array.isArray(rawOpts)
    ? rawOpts.map((o) => String(o ?? '').trim()).filter((o) => o.length > 1 && o.length < 140).slice(0, 4)
    : [];
  return { narration, minutes, dice, action, options: dice ? [] : options };
}

/** Yanıt şeması: Ollama modeli bu biçimin dışına çıkamaz (düşünme kapalıyken de alanlar sağlam gelir). */
const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    anlati: { type: 'string' },
    gecenDakika: { type: 'integer' },
    zar: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            neden: { type: 'string' },
            yetenek: { type: 'string', enum: [...ABILITY_IDS] },
            zorluk: { type: 'integer' },
          },
          required: ['neden', 'yetenek', 'zorluk'],
        },
      ],
    },
    eylem: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          properties: {
            tur: { type: 'string', enum: ['yuru', 'dinlen', 'uyu', 'ara', 'ic', 'ye', 'saldir', 'kac', 'saklan', 'konus', 'mekan', 'al', 'sat', 'calis'] },
            yon: { type: 'string' },
            dakika: { type: ['integer', 'null'] },
            hedef: { type: 'string', enum: ['su', 'yiyecek', 'odun', 'tas', 'iz', 'genel'] },
            esya: { type: 'string' },
            yer: { type: 'string' },
            adet: { type: 'integer' },
            pazarlik: { type: 'boolean' },
            kisi: { type: 'string' },
            tutum: { type: 'string', enum: ['olumlu', 'olumsuz', 'notr'] },
          },
          required: ['tur'],
        },
      ],
    },
    secenekler: { type: 'array', items: { type: 'string' } },
  },
  required: ['anlati', 'gecenDakika', 'zar', 'eylem', 'secenekler'],
};

export async function runNarratorTurn(
  model: string,
  settings: NarratorSettings,
  history: HistoryItem[],
  brief: string,
  input: string,
  signal?: AbortSignal,
  summary = '',
  onNarration?: (text: string) => void
): Promise<NarratorTurn> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...(summary
      ? [{ role: 'system' as const, content: `ŞİMDİYE KADAR OLANLARIN ÖZETİ (aşağıdaki konuşmadan önce):
${summary}` }]
      : []),
    ...history.slice(-MAX_HISTORY),
    { role: 'user', content: `DURUM (motordan, kesin bilgi):\n${brief}\n\n${input}` },
  ];
  const reply = await chat(model, messages, {
    schema: REPLY_SCHEMA,
    think: settings.think,
    options: samplingOptions(settings),
    signal,
    onDelta: onNarration ? (content) => onNarration(partialNarration(content)) : undefined,
  });
  return { ...parseNarratorReply(reply.content), thinking: reply.thinking, durationMs: reply.durationMs, raw: reply.content };
}
