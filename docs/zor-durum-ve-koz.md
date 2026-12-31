# Zor durum ve koz

Biri darda kalınca ötekiler bunu görür ve huyuna göre davranır. Oyuncu ve bütün sakinler aynı kuraldan geçer: `src/leverage.ts` (`respondToNeed`).

| Seçim | Neden | Örnek |
|---|---|---|
| Karşılıksız yardım | merhamet, yakınlık | bir gecelik bedava oda |
| Adil anlaşma | dürüstlük, sorumluluk | oda parası 14 günde ya da 2 saat iş |
| Çıkar sağlama | çıkarcılık, dürüst olmama | 2,5 katı borç, 5 gün, ya da 6 saat ağır iş |
| Uzak durma | kuşku, kin | söze girmez |

## Oyuncu darda (`src/narrator/plight.ts`)

- Hancı parasızlığı ve açlığı, şifacı yarayı, gözü paraya bakan bir sakin başındaki ödülü görür. Kişi başına günde bir kez.
- Konuşma `dealings.ts` içinde "zor" türüyle adım adım yürür: fark eder → şartını söyler → borç, iş, pazarlık ya da ret.
- Her şartın yanında çalışarak ödeme vardır. Ret bedelsizdir; tek istisna sus payıdır, vermeyeni kişi ele verebilir.
- Durumu çok ağır olana iyi yürekli biri sormadan yardım eder (`npcMind.ts`, eski kural).
- Vade geçerse güven ve ün düşer, ağır borç büyür, üçüncüsünde başa ödül konur.

## Oyuncu başkasının darlığını kullanır

`koz` eylemi: `borcver` (istenirse ağır faizle), `sikistir` (para ya da bilgi), `bagisla`, `ode`. Karşısındaki kendi kararını verir. Sıkıştırmak güveni düşürür, kin bırakır; kişi 90 gün içinde şikâyet edebilir ya da anlatabilir. Yönetici ailelerin sırları eskisi gibi `sir` eylemiyle kullanılır.

## Sakinler arasında

`stepLeverage` her sabah çalışır: yardım, adil borç, ağır borç, sus payı; vadesi gelince ödeme, bağışlama, sıkıştırma ya da kavga. Oyuncu bunu ancak ikisini yan yana görünce, altında kalan ona güvenince ya da dedikoduya düşünce bilir.

## Sabit sınır

Koz yalnızca para, iş, bilgi ve sessizlik içindir; başka bir karşılık türü tanımlı değildir ve eklenmez. Aralarında koz, borç ya da yeni bir darlık yardımı olan iki kişi arasında yakınlaşma açılmaz, açıksa kapanır (`boundByNeed`). Ayarı yoktur.

Denemek için: `npx tsx scripts/karar/koz.ts`
