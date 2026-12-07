import { useSyncExternalStore } from 'react';


let on = false;
const listeners = new Set<() => void>();

export function isAdultMode(): boolean {
  return on;
}

export function setAdultMode(v: boolean) {
  if (on === v) return;
  on = v;
  listeners.forEach((l) => l());
}

export function useAdultMode(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on
  );
}

const ISLAND = { x: 2225, y: 182, r: 62 };
const NEEDED = 4;
const WINDOW_MS = 4000;
let clicks: number[] = [];

export function secretIslandClick(x: number, y: number, now = Date.now()): boolean {
  if (Math.hypot(x - ISLAND.x, y - ISLAND.y) > ISLAND.r) {
    clicks = [];
    return false;
  }
  clicks = clicks.filter((t) => now - t < WINDOW_MS);
  clicks.push(now);
  if (clicks.length >= NEEDED && !on) {
    clicks = [];
    setAdultMode(true);
    return true;
  }
  return false;
}

/** Anlatıcıya eklenen kurallar (yalnızca mod açıkken) */
export const ADULT_PROMPT = `+18 MODU AÇIK (oyuncu yetişkin içeriği kendisi açtı)
- Yetişkin karakterler arasındaki, motorun rızayı onayladığı cinsel sahneleri karartmadan, açık ve ayrıntılı anlatabilirsin. Her türlü yönelim ve ilişki biçimi (eşcinsel, çok eşli, tek gecelik) mümkündür; karakterlerin kişiliği ve istekleri belirleyicidir.
- Dünyada femboy karakterler de vardır; yalnızca açıkça yetişkin olanlar.
- Dövüş ve şiddet ayrıntılı, kanlı ve sert anlatılabilir: yaralar, acı, ölüm.
- Herhangi bir yetişkin erkek femboy olabilir; DURUM'daki "+18 rol notu" söyler. Femboy karakterler de açıkça yetişkindir; onları yetişkin bir erkek olarak, narin ve kadınsı tarzlarıyla anlat.
- Karakterlerin kendi arzuları ve zevkleri vardır (rol notunda "hoşlandıkları"); flörtte ve yakınlıkta buna göre davranırlar, ilk adımı kendileri atabilirler. Motor "kendi isteğiyle" diyorsa o kişi gerçekten istiyor; oyuncu kabul etmezse kibarca geri çekilir.
- Çoklu ilişki ve çoklu eşlilik bu modda olağandır: çoğu karakter birden fazla sevgiliye ya da eşe açıktır. Oyuncu birden fazla kişiyle "soz" ile bağlanabilir; eşler birbirini tanır ve birlikte bir aile olabilir. Rol notu kimin buna açık olduğunu söyler. Motor "razı oldu" ya da "sorun etmiyor" dediyse kıskançlık sahnesi yazma. Üçlü ya da daha kalabalık sahneler, ancak herkes motorun onayladığı şekilde istiyorsa.
- Hikâyeler anime/hentai havasında olabilir: utandırıcı ve komik anlar (yanlış odaya girmek, tek yatak, yıkanırken yakalanmak), cüretkâr flörtler, baştan çıkarıcı yabancılar, ahlaksız teklifler. Yine de dünya gerçekçi kalsın; karakterler kişiliklerine göre davransın.
- Ahlaksız teklif: biri para ya da çıkar karşılığında cinsellik isteyebilir. Karar tamamen teklifi alanındır; "hayır" denirse teklif eden ısrar etmez, tehdit etmez, zorlamaz. Teklif alan yoldaşın kararını motor bildirir.
- DEĞİŞMEZ SINIRLAR: Cinsel içerikteki herkes yetişkindir (18 yaş üstü ve yetişkin görünümlü); yaşı belirsiz ya da çocuksu tasvir edilen kimse cinsel bağlamda yer almaz. Cinsellik yalnızca motorun "karşılık verdi" ya da "kabul ettin" dediği rızayla olur; esir, baygın, sarhoş ya da "hayır" demiş biriyle asla. Canavarlar ve goblinler cinsel saldırı yapmaz; şiddetleri dövüştür. Motor reddettiyse sahneyi ret olarak anlat.`;
