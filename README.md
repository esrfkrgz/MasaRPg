# MasaRPg — Harita Oyunu

Tarayıcıda çalışan, **tek sayfalık (SPA)**, hex ızgarası üzerine kurulu fantastik bir dünya
simülasyonu. 2.752 × 1.536 piksellik resim tabanlı (painterly) bir harita; üzerinde altı
yerleşim, on yedi adlandırılmış bölge, kervan yolları, goblin kampları ve kendi kendine
işleyen bir ekonomi var.

Projenin tamamı **Canvas 2D** ile çizilir — Three.js, WebGL veya oyun motoru yoktur.
Simülasyon tamamen istemci tarafındadır; sunucu, API veya veritabanı gerekmez.

> Kısa tanım: *Bir haritaya bakıp içinde yaşayan dünyayı izlediğiniz, müdahale etmek yerine
> gözlemlediğiniz bir “diorama” simülasyonu.* Şu an oyuncu ekonomiyi yönetmez; haritayı
> gezer, bölgeleri inceler, şehirlere girer, zamanı hızlandırır ve dünyanın kendi
> kendine verdiği tepkileri izler.

---

## İçindekiler

1. [Ne amaçlıyor?](#ne-amaçlıyor)
2. [Öne çıkan özellikler](#öne-çıkan-özellikler)
3. [Hızlı başlangıç](#hızlı-başlangıç)
4. [Teknoloji yığını](#teknoloji-yığını)
5. [Mimari ve veri akışı](#mimari-ve-veri-akışı)
6. [Dosya haritası](#dosya-haritası)
7. [Dünya: harita, hex ızgarası ve ölçek](#dünya-harita-hex-ızgarası-ve-ölçek)
8. [Yerleşimler ve bölgeler](#yerleşimler-ve-bölgeler)
9. [Zaman, mevsim ve gece/gündüz](#zaman-mevsim-ve-gecegündüz)
10. [Ekonomi modeli](#ekonomi-modeli)
11. [Ticaret ve kervanlar](#ticaret-ve-kervanlar)
12. [Nüfus, refah, suç ve hastalık](#nüfus-refah-suç-ve-hastalık)
13. [Lonca ve görev sistemi](#lonca-ve-görev-sistemi)
14. [Goblin tehdidi](#goblin-tehdidi)
15. [Hava durumu ve yol koşulları](#hava-durumu-ve-yol-koşulları)
16. [Dünya olayları günlüğü](#dünya-olayları-günlüğü)
17. [Render motoru](#render-motoru)
18. [Etkileşim ve kontroller](#etkileşim-ve-kontroller)
19. [Şehir detay görünümü](#şehir-detay-görünümü)
20. [Performans stratejisi](#performans-stratejisi)
21. [Sınırlamalar (bilinçli olarak “yok” olanlar)](#sınırlamalar-bilinçli-olarak-yok-olanlar)
22. [Geliştirme rehberi](#geliştirme-rehberi)
23. [Bilinen tuzaklar](#bilinen-tuzaklar)

---

## Ne amaçlıyor?

Proje, “harita tabanlı etkileşimli oyun” fikrinin **canlı bir dünya** üzerine kurulmuş
hâli. Amaç, statik bir harita görselinin üzerine, sürekli akan ve birbirine bağlı
sistemler yerleştirmek:

- **Ekonomi** stok, üretim, tüketim ve ticaret sevkiyatlarıyla kendi kendine işler.
- **Nüfus** gıda bolluğuna, memnuniyete ve suça göre doğar/azalır.
- **Lonca partileri** goblin kamplarına, orman bitkilerine ve kervanlara görev yapar.
- **Goblin İni** açlığa göre saldırganlaşır, baskın düzenler, esir alır, yeni kamp kurar.
- **Mevsim ve hava** yolları bozar, kervanları geciktirir, hasadı düşürür.
- Bütün bunlar **gece/gündüz döngüsü**, yanan fenerler, bulut gölgeleri, animasyonlu su,
  uçan martılar ve kervan konvoylarıyla birlikte çizilir.

Oyuncu tarafında ise keşif, inceleme ve zaman kontrolü var: haritayı kaydırıp
yakınlaştırabilir, hex seçip bölge metriklerini okuyabilir, şehirlerin içine girip canlı
stok/ticaret panellerini inceleyebilir, oyun hızını 0–500× arasında değiştirebilir.

---

## Öne çıkan özellikler

- **3.552 hex** (74 × 48), pointy-top, odd-r offset koordinat sistemi.
- **6 yerleşim**: Altınova, Yeşilkoru, Çamlıyuva, Başakbükü, Söğütçay ve Goblin İni.
- **17 adlandırılmış bölge**: yollar, nehirler, tarım alanları ve goblin vadisi.
- **6 ticari mal** (tahıl, et, tuz, odun, demir, zanaat) ve **5 ticaret rotası**.
- **4 maceracı partisi** (C/B/A sınıfı) ve otomatik üretilen görev panosu.
- **Dinamik goblin tehdidi**: ini, uydu kamplar, baskınlar, esirler, devriye/baskın menzili.
- **Mevsimsel üretim**, kış ihtiyatı, hasat fazlası, gıda kıtlığı.
- **Hava durumu** (açık/yağmur/fırtına/kar) → yol bütünlüğü → kervan süresi.
- **Gece/gündüz**: alacakaranlık tonlaması, ~109 mimari ışık, fener titremesi.
- **Animasyonlu deniz/göl**: flood-fill su maskesi, kıyı dalgaları, gerçek boyanmış parıltılar.
- **Bulut gölgeleri**, **martı sürüsü**, **yaban hayatı**, **kırsal işçiler**, **kervanlar**.
- **Şehir detay ekranı**: 2K gündüz + gece panoraması, tıklanabilir landmarklar.
- **Deterministik simülasyon**: seed'li LCG (aynı saatlik adım dizisi aynı sonucu verir).

---

## Hızlı başlangıç

Gereksinim: **Node.js 20+** (bu depoda Node 26 ile test edildi).

```bash
npm install                      # bağımlılıklar
npm run dev                      # http://localhost:3000
```

Windows'ta ek olarak depo kökünde bir **`baslat.cmd`** var (yerel yardımcı, git'te
izlenmiyor): çift tıklayınca bağımlılıkları kontrol eder, sunucuyu başlatır ve 6 saniye
sonra tarayıcıyı açar.

Diğer komutlar:

| Komut | Açıklama |
|---|---|
| `npm run dev` | Vite geliştirme sunucusu, port 3000, `0.0.0.0` (ağdan erişilebilir) |
| `npm run build` | Üretim derlemesi → `dist/` |
| `npm run preview` | Derlenmiş sürümü önizleme |
| `npm run lint` | `tsc --noEmit` ile tip kontrolü |

> `esbuild` sürümü Vite 8 ile uyumlu olacak şekilde `^0.28`'e sabitlendi; bu yüzden
> `npm install` doğrudan çalışır. Eski bir kilit dosyasıyla peer-dependency hatası
> alırsanız `--legacy-peer-deps` yedek çözümdür.

`.env` **gerekmez**. `.env.example` ve `metadata.json` Google AI Studio iskeletinden
kalmadır; `GEMINI_API_KEY` kodun hiçbir yerinde okunmaz.

---

## Teknoloji yığını

| Katman | Kullanılan |
|---|---|
| Çalışma ortamı | Node.js 20+ (bu depoda Node 26 ile test edildi) |
| UI | React 19 + TypeScript |
| Derleme | Vite 8 |
| Stil | Tailwind CSS v4 (`@tailwindcss/vite`), utility-first, ayrı config yok |
| İkonlar | `lucide-react` |
| Çizim | Ham Canvas 2D (`getContext('2d')`) |
| Fontlar | Cinzel (başlık) + Plus Jakarta Sans (metin), Google Fonts |
| Simülasyon | Saf TypeScript, seed'li LCG |
| Backend | **Yok** |

Bağımlılık listesi temiz: `express`, `dotenv`, `@google/genai`, `motion`, `autoprefixer`
ve `tsx` kaldırıldı. `esbuild` yalnızca Vite'ın peer gereksinimi için duruyor.

---

## Mimari ve veri akışı

```
                    ┌──────────────────────────────────────────┐
                    │                 App.tsx                  │
                    │  state: zoom/pan/seçim/şehir/hız/araç    │
                    │  refs : economy · gameMinutes · water    │
                    └───────┬───────────────┬──────────────────┘
                            │               │
        requestAnimationFrame (tek döngü)   │
                            │               │
        ┌───────────────────▼───┐   ┌───────▼─────────────────┐
        │ stepWorldEconomy()    │   │ drawWorldMap()          │
        │ (economySimulation)   │   │ katman katman canvas    │
        │ 1 saatlik adımlar     │   │ (aşağıdaki çizim sırası)│
        └───────┬───────────────┘   └───────┬─────────────────┘
                │                           │
   stepGuildSystem (guildSimulation)   waterAnimation · nightLighting
   hava/yol/nüfus/olaylar              cloudShadows · caravanAnimation
                │                      seabirdAnimation · goblinCampRender
                ▼                      guildRender · livingAtmosphereRender
        economyRef.current  ──►  economyVersion++  ──►  paneller yeniden render
```

Kritik tasarım kararı: **simülasyon state'i React state'inde değil, `useRef` içinde
tutulur ve yerinde mutasyona uğratılır.** React'e yalnızca “bir şey değişti” sinyali
olan `economyVersion` sayacı gider. Böylece saniyede 60 karede yüzlerce nesne
güncellenirken gereksiz render oluşmaz.

---

## Dosya haritası

| Dosya | Satır | Rol |
|---|---:|---|
| `src/economySimulation.ts` | 3.287 | Dünyanın beyni: stoklar, üretim/tüketim, ticaret, hava, nüfus, goblinler, olaylar |
| `src/worldData.ts` | 2.148 | Şehirler, landmarklar, bölgeler, yamalar, görsel yolları, lore metinleri |
| `src/caravanAnimation.ts` | 1.853 | Spline rota üzerinde kervan/at/araba/yaya çizimi |
| `src/guildSimulation.ts` | 1.791 | Lonca partileri, görev üretimi, çatışma, ödüller, garnizon |
| `src/CityDetailView.tsx` | 1.773 | Şehir içi ekran: panorama, landmarklar, canlı paneller |
| `src/App.tsx` | 1.518 | Kabuk: rAF döngüsü, canvas, kamera, seçim, araç çubuğu, çizim orkestrasyonu |
| `src/hexEnvironment.ts` | 1.311 | Hex başına rakım/nem/verim/tehlike metrikleri, canlı zenginleştirme |
| `src/waterAnimation.ts` | 1.219 | Su maskesi, kıyı dalgaları, göl dalgacıkları, parıltılar |
| `src/goblinCampGeo.ts` | 755 | Kamp yerleşimi için aday üretimi ve puanlama |
| `src/GuildPanel.tsx` | 652 | Lonca panosu (ilanlar, partiler, tarife, kayıtlar) |
| `src/HexInspectorPanel.tsx` | 539 | Hex / bölge müfettişi |
| `src/nightLighting.ts` | 464 | Alacakaranlık, gece tonu, 109 mimari ışık |
| `src/hexPathfinding.ts` | 375 | A* yol bulma ve polyline örnekleme |
| `src/cloudShadows.ts` | 347 | Bulut sprite'ları ve sürüklenme |
| `src/mapGrid.ts` | 295 | Hex matematiği, komşuluk, ölçek sabitleri |
| `src/cityPatch.ts` | 291 | Hex sınırından yumuşak kenarlı görsel yama üretimi |
| `src/goblinCampRender.ts` | 290 | Kamp görselleştirme ve tehdit halkaları |
| `src/seabirdAnimation.ts` | 254 | Martı yörüngesi, bank açısı, gölge |
| `src/WorldEventsPanel.tsx` | 234 | Dünya olayları kroniki |
| `src/worldTerrainAtlas.ts` | 233 | 74×48 arazi/orman/kaya/kar veri atlası |
| `src/guildRender.ts` | 213 | Parti tokenları ve rota çizimi |
| `src/livingAtmosphereRender.ts` | 153 | İşçiler, sürüler, yağış partikülleri |
| `src/TimeHud.tsx` | 145 | Takvim/hava/hız göstergesi |
| `src/gameTime.ts` | 143 | Takvim, mevsim, gece/gündüz eğrileri |
| `src/currency.ts` | 99 | Para biçimlendirme + statik bölgesel tarife |

Görseller: `src/assets/images/` (26 JPG, ~20 MB — şehir/gece/yol panoramaları) ve
`public/assets/aistudio/` (yalnızca dünya haritası `world_map_north_sea_v3.jpg`).

---

## Dünya: harita, hex ızgarası ve ölçek

| Parametre | Değer | Kaynak |
|---|---|---|
| Harita uzayı | 2.752 × 1.536 px | `mapGrid.ts` |
| Hex tipi | Pointy-top, **odd-r offset** | `mapGrid.ts` |
| Hex yarıçapı | 22 px | `HEX_RADIUS` |
| Izgara | 74 sütun × 48 satır = **3.552 hex** | `GRID_COLS/ROWS` |
| Ölçek | **392 px = 27 km** (Söğütçay ↔ Altınova) | `REFERENCE_ROAD_*` |
| Hex yarıçapı (km) | ≈ 1,52 km | `HEX_RADIUS_KM` |
| Komşu merkez mesafesi | ≈ 2,62 km | `HEX_NEIGHBOR_DIST_KM` |
| Hex alanı | ≈ 5,97 km² ≈ 597 hektar | `HEX_AREA_*` |

Koordinatlar `hexKey(col,row)` ile `"col,row"` biçiminde anahtarlanır. Piksel → hex
dönüşümü axial → cube yuvarlama ile yapılır (`pixelToHex`), böylece fare hangi hex'in
üzerindeyse doğru hücre bulunur.

Her hex için `hexEnvironment.ts` şu metrikleri üretir: rakım (m), verimlilik, nem, orman
örtüsü, erişilebilirlik, tehlike, baskın olasılığı, devriye karşılaşma olasılığı,
yerleşim etkisi, en yakın merkez/devriye, komşular, eğim, yaban hayatı ve şifalı bitki
zenginliği. Taban değerler arazi tipine göre atanır; ardından nem difüzyonu ve yerleşim
etkisi geçişleri uygulanır.

**Arazi tipleri:** deniz, göl, kıyı, nehir, yol, yerleşim, tarım, ova, orman, dağ, alp.
Hareket maliyetleri A* için sabittir: yol 0,44 · ova 0,78 · orman 1,18+ · dağ 2,15 ·
alp 6,5 · su geçilemez.

---

## Yerleşimler ve bölgeler

| Yerleşim | Tür | Nüfus | Karakter |
|---|---|---:|---|
| **Altınova** | Surlu ticaret şehri (insan) | 10.000 | Tuz ve demir üretir, tahıl ithal eder |
| **Yeşilkoru** | Kıyı ormanı şehri (elf) | 12.000 | Kendine yeterli; zanaat ve odun fazlası |
| **Çamlıyuva** | Orman klanı (hayvan kulaklılar) | 2.200 | Av eti, kürk, şifalı bitki |
| **Başakbükü** | Köy (insan) | 220 | Tahıl ambarı; kapasitesi gerçekten sınırlı |
| **Söğütçay** | Köy (insan) | 180 | Odun, kereste ve balık |
| **Goblin İni** | Lair | 540 goblin | Yalnızca et stoklar; açlık → saldırganlık |

**17 adlandırılmış bölge**: Doğu Kervan Yolu, Çamlıyuva Patikası, Göl Ticaret Yolu, İç Göl
Sandal Hattı, Kuzey Köy Yolu, Irmak Köyü Yolu; Başakbükü/Irmakbükü/Altınova Kuzey
Tarlaları; Buzulbükü Irmağı, Altınçay, Buzulgeçit Deresi, Zümrüt Vadi Deresi, Yeşilkoru
Deresi, Güney Orman Irmağı, Çamlıyuva Deresi ve Goblin Vadisi.

Bölgeler hex kümelerinden oluşur; görsel olarak “feather” (yumuşak kenarlı) yamalar hâlinde
haritaya bindirilir. Yamalar `cityPatch.ts` tarafından offscreen canvas'ta alfa maskesiyle
bir kez üretilip önbelleğe alınır.

---

## Zaman, mevsim ve gece/gündüz

- Oyun **0. Yıl, 1. Gün, 07:00**'de başlar.
- **1× hızda**: gerçek saniyede 12 oyun dakikası → **1 oyun günü = 2 gerçek dakika**.
- Hız kademeleri: `0` (duraklat), `1`, `2`, `10`, `500`.

| Hız | Oyun dk / gerçek sn | 1 oyun günü | 1 oyun yılı |
|---:|---:|---:|---:|
| 1× | 12 | 120 sn | ~12,2 saat |
| 2× | 24 | 60 sn | ~6,1 saat |
| 10× | 120 | 12 sn | ~73 dk |
| 500× | 6.000 | 0,24 sn | ~88 sn |

**Mevsimler** (365 günlük yıl): İlkbahar 1–90, Yaz 91–185, Sonbahar 186–275, Kış 276–365.

**Gün fazları** (saat bazlı):

| Faz | Aralık |
|---|---|
| Gece | < 05:00 veya ≥ 20:30 |
| Şafak | 05:00 – 07:00 |
| Gündüz | 07:00 – 17:30 |
| Akşam | ≥ 17:30 |

Görsel aydınlatma ayrı eğrilerle hesaplanır: `nightBlend` (karartma), `twilightWarmth`
(gün doğumu/batımı sıcaklığı) ve `lanternIntensity` (fenerler). Fenerler 17:45'ten
itibaren güçlenip ~19:20'de tam yanar; sabah 05:45–07:00 arasında söner.

Simülasyon **1 saatlik adımlarla** ilerler (`stepWorldEconomy`). Tek çağrıda en fazla 240
saat işlenir; bu, sekme arka plandan döndüğünde oluşabilecek “donma”yı engeller. Mevsim
değişimi üretim katsayılarını, kervan sürelerini ve yol hedeflerini aynı adımda yeniden
hesaplar.

---

## Ekonomi modeli

### Mallar

| ID | Etiket | Birim |
|---|---|---|
| `tahil` | Tahıl ve Un | çuval |
| `et` | Av Eti ve Balık | fıçı |
| `tuz` | Kaya Tuzu | yük |
| `odun` | Odun ve Kereste | tomruk |
| `demir` | Demir ve Alet | sandık |
| `ozel` | Zanaat Malları | balya |

### Saatlik üretim/tüketim

```
dailyProd = seasonFactor(season, warmProd[g], winterProd[g])
dailyCons = seasonFactor(season, warmCons[g], winterCons[g]) × (population / initialPop)
stocks[g] = clamp(stocks[g] + (dailyProd − dailyCons) / 24, 0, capacity[g])
```

- **Üretim nüfusa ölçeklenmez**; **tüketim ölçeklenir**. Nüfus artışı doğrudan gıda
  baskısı yaratır.
- Mevsim faktörü: kış → kış değeri; sonbahar → sıcak değer × 1,12 (hasat bonusu);
  ilkbahar → %95 sıcak + %5 kış; yaz → sıcak değer.
- Üretim düzeltmeleri: kırsal iş verimliliği (0,72–1,0), yırtıcı baskısı (×0,91),
  Goblin İni'nde nüfus oranı.
- Tüketim politikaları: `winter_caution` tahılı ×0,92; `shift_to_meat` tahılı ×0,86,
  eti ×1,24.
- `reserveFloor`: bir şehir rezervinin altına inmeden ihracat yapmaz.
- Kapasite taşarsa mal **kaybolur** (taşma cezası).
- **Gıda günü** = `(tahıl + et×1,15) / (tahılTüketimi + etTüketimi)`.

### Fiyat, vergi, enflasyon

**Yok.** Ekonomi miktar/stok akışı üzerine kuruludur; ticaret mal takasıdır. Dinamik
fiyat, arz-talep eğrisi, enflasyon, vergi veya şehir hazinesi bulunmaz. `currency.ts`
**para biçimlendirme** ve **statik bölgesel tarife** (han yemeği, özel oda, gündelikçi
yevmiyesi, kulak ödülü) sağlar; bu tarife simülasyonda fiyat olarak kullanılmaz:
**1 Altın = 10 Gümüş = 100 Bakır**, tüm iç değerler tam sayı bakır.

### Otomatik politikalar

Yönetim kararları oyuncuya sorulmaz; stok durumuna göre türetilir: `balanced`,
`prioritize_grain`, `shift_to_meat`, `winter_caution`, `bridge_relay`, `raider_lair`.
Her değişim dünya olayı olarak kaydedilir ve ticaret sevkiyat miktarlarını değiştirir.

### Kırsal emek ve yırtıcı döngüsü

Şehirlerin dışında da çalışan bir ekonomi var:

- **Kırsal işçiler** (`RURAL_HUB_ANCHORS`) gündüz 06–20 arasında tarla, kereste, av ve
  toplama noktalarında görünür. Verimleri 0,72–1,0 arasında; hava (fırtına 0,82, kar
  0,87, yağmur 0,94), yırtıcı baskısı ve gece barınması bunu düşürür. Durumlar
  `sheltered_night`, `sheltered_threat`, `weather_slowed` olarak izlenir.
- **Yırtıcı aktivitesi** bölgesel bir sayaçtır; 45'i aşınca Söğütçay/Çamlıyuva odun ve et
  üretimi ×0,91 olur. Loncanın av görevi bu sayacı 22 puan düşürür ve birkaç gün
  sakinlik sağlar.
- **Şifalı bitki toplama** ayrı bir stoktur; hastalık hedefini ve parti iyileşmesini
  etkiler.

---

## Ticaret ve kervanlar

Beş rota vardır:

1. Başakbükü ↔ Söğütçay (Kuzey Köy Yolu)
2. Söğütçay ↔ Altınova (Irmak Köyü Yolu)
3. Altınova ↔ Çamlıyuva (Çamlıyuva Patikası)
4. Çamlıyuva ↔ Yeşilkoru (İç Göl Sandal Hattı)
5. **Doğu Kervan Yolu** (dış dünya: “Doğu Kervanı”)

Akış:

1. Rotanın `nextDispatchAt` zamanı gelir.
2. Gönderen şehirden **rezerv üstü** stok alınır.
3. Kervan yola çıkar; varış süresi mesafe, mevsim, yol bütünlüğü ve tehlikeye göre
   hesaplanır (ör. Söğütçay–Altınova 22–26 saat, kışın 30–36 saat).
4. Varışta alıcı stoğuna eklenir, kapasiteyle sınırlanır.

Tehlike mekaniği: aynı rotada 2 baskın olursa rota **“Tehlikeli Yol”** olur (5,5 gün).
Eskort bu süreyi 2,5 güne indirir ve 4,5 gün bonus verir. Tehlikeli rotada varış ×1,15,
sevkiyat aralığı ×1,38.

Haritada gördüğünüz kervanlar kozmetik değildir; simülasyondaki sevkiyatlarla aynı
zamanlamayı ve rotaları kullanır.

---

## Nüfus, refah, suç ve hastalık

Her saat, her yerleşimde:

- **Doğum/ölüm**: taban devir hızı `max(0,035, pop × 0,00014)`. Memnuniyet ≥ 65 ise
  büyüme hızlanır, düşükse ölüm artar. Suç ve kalabalık ölümü yükseltir. Kesirli
  biriktirici tam sayıya ulaşınca nüfus değişir. Nüfus `maxPop × 1,01` ile
  `initialPop × 0,72` arasında kalır.
- **Memnuniyet**: gıda momentumu, suç, zanaat bolluğu ve tehlikeli rota sayısına göre
  hedefe doğru yavaşça yaklaşır (18–96 aralığı).
- **Gıda bolluğu momentumu** (`foodSurplusMomentum`): hedef, `(foodDaysCover − 3) × 5,2`
  artı ısınma ve tuz bonusu; 5–100 arası, ~10 günlük üstel hareketli ortalama. Bu değer
  hem memnuniyeti hem üretim politikalarını besler.
- **Suç**: gıda kıtlığı (`foodDaysCover < 6`) suçu hızla artırır; memnuniyet düşürür.
- **Hastalık**: kış, gıda/yakacak sıkıntısı ve şifalı bitki stoğuna bağlı olarak
  %0,20–%1,25 bandında.
- **İşçi/asker dağılımı yoktur**; üretim nüfusa oranlanmaz.
- **Göç yoktur** — tek istisna, kurtarılan esirlerin en yakın şehre katılması.

---

## Lonca ve görev sistemi

Lonca, bir **ilan panosu + dört maceracı partisi + garnizon doktrini**dir. Hanlar
(Altın Başak Hanı, Çam Ateşi Hanı) haritada **konum** olarak bulunur ve panoya buradan
erişilir; ancak lonca için bina, seviye veya yükseltme mekaniği **yoktur**.

| Parti | Sınıf | Kişi | Günlük iaşe | Başlangıç kesesi |
|---|---|---:|---:|---:|
| Demir Kalkan Çaylakları | C | 4 | 150 bakır | 1.500 bakır |
| Bakır Ok İz Sürücüleri | C | 4 | 150 bakır | 1.500 bakır |
| Gümüş Mızrak Bölüğü | B | 5 | 180 bakır | 2.800 bakır |
| Şafak Kılıcı Muhafızları | A | 6 | 200 bakır | 4.500 bakır |

Sınıf gücü C=1, B=2, A=3; hız C 4,5 / B 5,0 / A 5,5 km/saat.

**Görev türleri:** sürekli kulak ödülü (20 bakır/goblin), şüpheli kamp (40–58 altın),
doğrulanmış büyük kamp (90–150 altın), kervan eskortu (22–34 altın), orman bitkisi
(15–25 altın), yırtıcı avı (25–45 altın). Ödül bantları koddaki bakır aralıklarından
türetilir (ör. şüpheli kamp 4.000–5.800 bakır).

**Tırmanma:** C sınıfı 20+ goblinlik kampa denk gelirse çatışarak geri çekilir ve B/A
sınıfı için “doğrulanmış kamp” görevi açar. B sınıfı 32+ goblin ve sağlık < 70 ise görev
A sınıfına yükselir. Görev ataması 3 saatte bir kontrol edilir; açık orman görevleri 12
gün sonra düşer.

**Garnizon:** 750 muhafız surlarda bekler; yalnızca büyük krizde (≥3 büyük kamp veya
saldırganlık ≥ 88 vb.) sorti yapar.

**Loncanın ekonomiye etkisi:** şifalı bitki teslimi şehir stoğunu ve hastalığı iyileştirir;
av görevi yırtıcı aktivitesini düşürür; eskort rotayı sakinleştirir; kamp yıkımı esirleri
şehre döndürür. Ödüller para kaynağı, lonca harcamaları para havuzudur — şehir
ekonomisine para olarak yansımaz.

Bu köprüler simülasyonda ayrı fonksiyonlardır: `deliverMedicinalHerbs`, `calmPredators`,
`markRouteEscorted`, `destroyCamp` → `returnRescuedCaptives`.

---

## Goblin tehdidi

- **Goblin İni** tek gıda olarak et stoklar. `foodDaysCover < 11` olduğunda saldırganlık
  hızla yükselir; nüfus 520'yi aşınca sürü baskısı eklenir.
- Saldırganlık 34'ü geçince baskın olasılığı artar (42–86 saatte bir kontrol).
- Baskınlar yol güvenliğini düşürür, kervanları geciktirir, rota “Tehlikeli” olur.
- Esirler iniye taşınır; kış ve kıtlıkta esir kaybı artar.
- Nüfus 550'yi geçer ve kamp sayısı 4'ün altındaysa **uydu kamp** kurulur. Kamp yerleri
  `goblinCampGeo.ts` ile skorlanır: orman örtüsü, yol yakınlığı (“baskın tatlı noktası”),
  yerleşim/nehir/tarım mesafesi, denize komşu olmama.
- Haritada tehdit halkaları kampın yürüme yarıçapını, hover'da baskın menzilini gösterir.

---

## Hava durumu ve yol koşulları

| Durum | Hareket cezası | Nem Δ | Erişim Δ | Toplayıcılık |
|---|---:|---:|---:|---:|
| Açık | 1,00 | −2 | +4 | 1,00 |
| Yağmur | 1,07 | +12 | −8 | 0,92 |
| Fırtına | 1,18 | +18 | −18 | 0,74 |
| Kar | 1,16 | +6 | −20 | 0,65 |

Geçiş olasılıkları (mevsime göre):

| Mevsim | Açık | Yağmur | Fırtına | Kar |
|---|---:|---:|---:|---:|
| İlkbahar | %58 | %32 | %10 | — |
| Yaz | %75 | %18 | %7 | — |
| Sonbahar | %46 | %38 | %16 | — |
| Kış | %38 | %12 | %8 | %42 |

Süre: fırtına 7–14 saat, diğerleri 10–24 saat. Hava **globaldir** (bölgesel değil).

Etkileri: yol bütünlüğü (42–100; etiketler Açık / Çamurlu / Karlı-Buzlu / Bozuk),
kervan süresi, kırsal iş verimi (fırtına 0,82 · kar 0,87 · yağmur 0,94), goblin
toplayıcılığı, hex nem/erişim metrikleri ve haritadaki yağış partikülleri.

Not: Hava, şehir üretimini **doğrudan** değiştirmez; etkisi kırsal iş, yol ve kervan
üzerinden dolaylıdır.

---

## Dünya olayları günlüğü

`WorldEvent` kayıtları (en fazla 80) sol alttaki panelde listelenir. Türler: sevkiyat,
teslimat, yönetim (politika), mevsim, ambar uyarısı, şehir (nüfus eşikleri), baskın,
lonca. Filtreler: **Tümü / Lonca / Ticaret / Yönetim / Uyarı**. Okunmamış sayacı vardır;
yerleşim bilgisi taşıyan olaya tıklanınca o şehir açılır.

Ek kayıtlar: son 36 ticaret, 48 lonca günlüğü, 44 görev geçmişi. Uyarılar
“5/6/12/18 günde bir” gibi throttle'larla üretilir; her karede olay yağmaz.

---

## Render motoru

### Çizim sırası (`drawWorldMap`)

1. Arka plan + dünya transformu
2. Temel harita görseli
3. Şehir yamaları
4. Yol / bölge yamaları
5. Animasyonlu su (deniz + göl)
6. Goblin kampları (tehdit halkası + gündüz görünümü)
7. Kervanlar, arabalar, yayalar
8. Deniz kuşları
9. Atmosfer: kırsal işçiler, yaban hayatı, mevsimsel hava/yol efektleri
10. Bulut gölgeleri
11. Gündüz/gece renk derecelendirmesi
12. Gece fener geçişi (kervan fenerleri + kamp ateşi parıltısı)
13. Maceracı partileri
14. Izgara / hover / seçim katmanı (ızgara kapalıyken yalnız etiketler)

### Alt sistemler

- **Su** (`waterAnimation.ts`): harita 1/4 ölçekte maskeye indirilir, BFS flood-fill ile
  deniz ve göl ayrı ayrı çıkarılır, kıyıdan uzaklık hesaplanır. Kıyı dalgaları 20 ölçülmüş
  noktada iki katmanlı Bézier yaylarıyla çizilir; sonuç `destination-in` ile surf maskesine
  kırpılır. Denizdeki parıltılar **gerçek boyalı piksellerden** tespit edilir (sentetik
  nokta üretilmez).
- **Gece** (`nightLighting.ts`): alacakaranlıkta `multiply` + `screen`, gece `multiply`
  karartma + ay ışığı gradyanı; 6 şehir ambiyans havuzu ve ~109 mimari ışık
  (`window/brazier/bonfire/elven/lantern/water_glow`) `lighter` ile çizilir.
- **Bulutlar** (`cloudShadows.ts`): noise değil, 6 el yapımı kümülüs reçetesi; 480×300
  offscreen sprite'lara radial gradyanla pişirilir, WNW→ESE sürüklenir, `multiply` ile
  basılır ve gece/gün batımında zayıflatılır.
- **Kervanlar** (`caravanAnimation.ts`): waypoint'ler Catmull-Rom spline ile
  düzleştirilir; konum yay uzunluğu üzerinden örneklenir. Oblique (3/4) projeksiyon,
  şerit offseti, kapı gölgesi, orman kanopisi karartması, gece feneri ikinci geçişi.
- **Martılar** (`seabirdAnimation.ts`): 10 kuş tek termal hub etrafında elips yörüngede;
  sonlu farkla hız/ivme, eğrilikten bank açısı, 3–4 kanat çırpma + süzülme zarfı.
- **Partiler** (`guildRender.ts`): A* waypoint'leri kesikli çizgi, kalkan tokenı, gece
  meşalesi, hover etiketi.

---

## Etkileşim ve kontroller

| Girdi | Sonuç |
|---|---|
| Sol tık (ızgara kapalı, sürüklemeden) | Şehre gir / bölge seç |
| Sol tuş sürükleme (ızgara kapalı) | Pan (4 px eşiği aşılırsa) |
| Orta tuş sürükleme | Pan |
| Tekerlek | İmleç merkezli zoom (1×–4,5×) |
| Sol tık (ızgara açık) | Hex seç / seçimi kaldır |
| Sürükleme (ızgara açık, fırça) | Hex boyama |
| `Shift` + sürükleme veya “alan” aracı | Dikdörtgen alan seçimi |
| Sağ tık / `Alt` + sürükleme | Alan seçiminden çıkar |
| `Boşluk` | Duraklat / 1× |
| `G` | Hex ızgarasını aç/kapat |
| `Esc` (şehir içinde) | Haritaya dön |
| Araç çubuğu | Şehir kısayolları, zoom, ızgara/atmosfer, fırça/alan, kopyala/temizle |

---

## Şehir detay görünümü

Bir şehre girildiğinde ana harita **hiç çizilmez**; yerine ayrı bir canvas ve ayrı bir
rAF döngüsü çalışır.

- **Görsel**: 2K gündüz panoraması + gece panoraması; `nightBlend` ile çapraz geçiş.
  Gece görseli yoksa `multiply` tint ile yedeklenir.
- **Landmarklar**: `detailU/detailV` normalize koordinatları ve `detailRadius` ile
  tıklanabilir. Hover'da nabız halkası, nokta ve etiket kutusu çizilir.
- **Paneller**: nüfus dökümü, depo stokları, konum/çevre profili, canlı ticaret akışı,
  yol durumu, hizmetler, mevsimsel ekonomi ve ticaret bağlantıları.
- **Altınova'da** “Hana Git” ile han görünümünde gömülü **lonca panosu** açılır.
- Şehir içi zoom 1×–3× arasındadır.

---

## Performans stratejisi

- **Offscreen önbellekler**: hex ızgarası tek sefer üretilir; şehir/yol yamaları, bulut
  sprite'ları, su maskeleri ve çalışma canvas'ları kalıcıdır.
- **Typed array'ler**: A* `Float32Array`/`Int32Array`/`Uint8Array` kullanır; maliyet
  tablosu bir kez hesaplanır.
- **DPR sınırı 2**: retina ekranlarda gereksiz piksel yükü alınmaz.
- **Ref tabanlı döngü**: animasyon state'i React dışında; `drawWorldMapRef`,
  `economyRef`, `hexEnvRef` stale closure'ı önler.
- **Throttle**: HUD tam dakika değişince, paneller saatlik adımda yenilenir.
- **Eşik eleme**: gece efektleri yalnız `lanternIntensity > 0.05` iken, atmosfer yalnız
  açıkken, şehir açıkken dünya hiç çizilmez.
- **Blend mode > filtre**: pahalı `ctx.filter` yerine `multiply/screen/lighter/
  destination-in` katmanları.

Belirgin bir dirty-rect veya zoom-bazlı LOD yoktur.

Animasyon saatleri oyun hızına göre ölçeklenir: su `min(2,2; 0,75 + 0,25×hız)`, trafik
1×/2×/10×/500× için sırasıyla 1,0 / 1,8 / 5,2 / 12,0, bulutlar 1,0 / 1,7 / 4,6 / 11,0.
Böylece 500× hızda kervanlar haritada ışınlanmış gibi değil, akıcı görünür.

---

## Sınırlamalar (bilinçli olarak “yok” olanlar)

Bunlar hata değil; mevcut tasarımın sınırı. README'yi okuyanın beklentisini doğru kurmak
için açıkça yazıyoruz:

- Dinamik fiyat, arz-talep fiyatlaması, enflasyon **yok**.
- Vergi, şehir hazinesi, bütçe **yok**.
- Lonca binası/seviyesi/yükseltmesi, inşaat **yok**.
- Lonca itibar/şöhret ilerlemesi, parti terfisi/XP **yok**.
- Genel nüfus göçü **yok** (yalnızca kurtarılan esirler).
- İşçi/asker oranı, işgücü dağıtımı **yok**.
- Oyuncu politikası belirleme **yok**; politikalar otomatik türetilir.
- **Save/load yok**: `localStorage`/`sessionStorage` kullanılmaz, sayfa yenilenince dünya
  sıfırdan başlar.
- Backend, API, LLM entegrasyonu **yok**.
- Atıl enum değerleri: `major_defense`, `standing_ears` (görev olarak), `investigating`.
- Mobilde dokunmatik jestler temel düzeyde; pan/zoom fare odaklı.

---

## Geliştirme rehberi

### Yeni bir şehir eklemek

1. `src/worldData.ts` → `WALLED_CITIES` dizisine kayıt ekle (hex aralığı, patch, hitArea,
   landmarklar, ekonomi, detay görselleri).
2. `src/economySimulation.ts` → `SettlementId` birleşimine ve `SETTLEMENT_CONFIGS`'a
   nüfus, stok, kapasite, rezerv, üretim/tüketim değerlerini ekle.
3. Gerekliyse `TRADE_ROUTES` / `ROUTE_META`'ya rota tanımla.
4. Görselleri `src/assets/images/` altına koy, yolları `worldData.ts` sabitlerine yaz.
5. `npm run lint` ve `npm run build` ile doğrula.

### Yeni bir animasyon katmanı eklemek

`drawWorldMap` içindeki doğru sıraya bir `draw*` çağrısı ekle; zaman parametresini
`waterAnimSecRef` yerine kendi ref'inle besle. Katmanın gece/gündüz davranışı için
`DayNightLighting` alanlarını kullan.

### Simülasyon dengesi

Tüm denge sabitleri ilgili modülün üst bölümünde toplanmıştır: `SETTLEMENT_CONFIGS`,
`WEATHER_META`, `POLICY_META`, `ROUTE_META`, `RANK_POWER`,
`STANDING_EAR_BOUNTY_COPPER`, `HERB_TEMPLATES`, `BEAST_TEMPLATES`. Ayrı bir
`constants.ts` yoktur.

### Determinizm

Simülasyon rassallığı `nextRand(state)` (LCG, seed `9482713`) üzerinden yürür;
`Math.random` yalnızca bulut görselinde kullanılır. Aynı saatlik adım dizisi aynı sonucu
verir; gerçek zamanlı hız değişimleri adım sayısını değiştirdiği için “duvar saati”
bazında birebir tekrar beklenmemelidir.

---

## Bilinen tuzaklar

1. **`npm install` peer çakışması** → `esbuild` `^0.28`'e sabitlendiği için artık
   yaşanmıyor. Eski bir `package-lock.json` ile hata alırsanız `--legacy-peer-deps`
   kullanın.
2. **OneDrive/klasör senkronu**: `node_modules` binlerce dosya üretir; senkron yavaşlar.
   Projeyi OneDrive dışına taşımak daha sağlıklıdır.
3. **`vite.config.ts` uyarısı**: `__dirname` kullanımı yeni Vite config loader'ında
   uyarı verir; `import.meta.dirname` tercih edilebilir.
4. **Tek chunk ~605 kB**: kod bölme (dynamic import) düşünülebilir.
5. **`dist/src/assets` kopyası**: `vite.config.ts` içindeki özel plugin, kök-göreli
   görsel URL'lerinin üretimde çalışması için `src/assets`'ı `dist`'e kopyalar —
   kaldırılmamalıdır.
6. **AI Studio artıkları**: `metadata.json`, `.env.example` ve
   `public/assets/aistudio/` (yalnızca kullanılan harita görseli kaldı) bu şablondan
   kalmadır. Marka adı artık `MasaRPg` (paket `masarpg`, başlık
   “MasaRPg — Harita Oyunu”).

---

## Lisans

Depoda lisans dosyası bulunmuyor. Kullanım/dağıtım için depo sahibinden izin alın.
