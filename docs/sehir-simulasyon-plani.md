# MasaRPg Şehir Simülasyonu Teknik Specifikasyonu

## Özet

Bu proje React + TypeScript + Vite ile yazılmış, tarayıcıda çalışan bir masaüstü RPG/simülasyonudur. Oyun durumu yalnızca bellekte tutulur; kayıt (save) veya serialize mekanizması yoktur, dolayısıyla eski kayıt uyumluluğu (migration) konusu şu an ortada değildir. Çekirdek motor `economySimulation.ts` içindeki `stepWorldEconomy(state, targetMinutes)` fonksiyonudur; her 60 oyun dakikası için bir kez `advanceHourStep(state, stepEndMinutes)` çalışır.

Bu belge, kullanıcının istediği beş şehir özelliğini bu motorun üzerine eklemeyi amaçlar: günlük ritim, stoğa bağlı fiyatlar ve kıtlık zinciri, söylenti ağı, şehir krizleri, takvim ve festivaller. Her özellik bağımsız bir "dilim" olarak ayrı bir modül dosyasında tutulur; `economySimulation.ts` daha da şişirilmez. Tüm hesaplar deterministik `nextRand(state)` üzerinden yapılır.

Kapsam dışı: yapay zeka anlatıcının kendisi (ancak söylenti verisi AI anlatıcının tüketebileceği biçimde sağlanır), kalıcı kayıt sistemi, çok oyunculu destek.

## Mevcut Durum Tablosu

Her satırda durum: VAR (kodda mevcut), KISMI (kısmen var), YOK (hiç yok).

- Günlük ritim — KISMI. `stepWorldEconomy` 60 dakikalık adımlarla ilerler; `STEP_MIN = 60`, tek çağrıda en fazla 240 adım. `getGameCalendar(totalMinutes)` `GameCalendarState` döner. `phase` ve `phaseLabel` zaten saklanıyor ve `TimeHud.tsx` gösteriyor. Gece aydınlatma `getDayNightLighting(hourFloat)` ile ayrı çalışıyor; `nightBlend`, `twilightWarmth`, `isDawn`, `lanternIntensity` üretiyor. `nightLighting.ts` statik ışık noktalarını çiziyor. Ancak saat bazlı davranış çok sınırlı: yırtıcı gece eşiği, kırsal işçi 06-20 barınması, gece yarısı sayaç sönümü. Şehir içi gün/gece yalnızca panorama geçişi. Pazar kalabalığı, gece kapı kapanması, devriye YOK.
- Fiyat ve stok — KISMI. Altı mal var: `tahil`, `et`, `tuz`, `odun`, `demir`, `ozel`. Her yerleşimde stok, kapasite, rezerv, üretim ve tüketim alanları var. Saatlik üretim ve tüketim mevsim ve nüfusla ölçeklenir; stok kapasitede kırpılır, taşan kaybolur. `foodDaysCover`, `foodSurplusMomentum`, `happiness`, `crimeRate` var. Kıtlık dolaylı çalışıyor: `scarcityPressure` ile mutluluk düşer, suç artar. FİYAT YOK. README bunu açıkça belgeliyor. `currency.ts` sadece para biçimlendirme ve `REGIONAL_ECONOMY_TARIFF` statik tablosu sağlıyor; bu tablo simülasyonda kullanılmıyor. Para birimi: 1 Altın = 10 Gümüş = 100 Bakır. Karaborsa ve isyan YOK.
- Söylenti ağı — YOK. `pushWorldEvent(state, kind, atMinutes, title, detail, settlementId?)` olayı anında global kronolojiye ekliyor; 80 kayıtla sınırlı; gecikme ve kişiye özel görünürlük yok. `WorldEventsPanel.tsx` tüm olayları global listeliyor. Mevcut `WorldEventKind` sekiz tür. Kervan gerçek: 5 rota, sevkiyat, varış, tehlike, eskort; kervan eskortu görevi tehlikeli rota sonrası açılıyor. Tek çarpıtma örneği `camp_rumor` lonca görevi: hedef koordinat ±1 hex bulanık, sürü büyüklüğü doğrulanmamış, keşifle `camp_confirmed`'a yükseliyor. AI anlatıcı katmanı YOK; metinler şablon.
- Şehir krizleri — KISMI. Hastalık sürekli oran olarak var: `illnessRatePct` 0.20-1.25 yüzde, `medicinalHerbStock`, `medicinalHerbCapacity`. Orman şifalı ot zenginliği hex bazında yenileniyor; hasat zenginliği düşürüyor; ot lonca göreviyle şehre dönüyor. Goblin baskınları var: Goblin İni sortisi ve uydu kamp baskınları; köy stoğu kırpılıyor, esir alınıyor, rota tehlikeli oluyor, esir kurtarma nüfusu artırıyor. Salgın olayı, yangın, hırsızlık dalgası, mülteci YOK. `crimeRate` hiçbir somut olaya dönüşmüyor. `major_defense` görev türü tanımlı ama hiç üretilmiyor.
- Takvim ve gelenekler — KISMI. Yıl 365 gün; mevsim gün aralığından türetiliyor; mevsim geçişinde `season_change` olayı. Mevsim üretim, kervan süresi, yol hedefi, yırtıcı, hastalık, ot toplamayı etkiliyor. Ay veya hafta günü YOK; `GameCalendarState`'te `day`, `hour`, `hourFloat` var. Bayram, festival, gündönümü YOK; tek eşleşme düzyazı lore. Suç oranı mevsimsel değil. Festival görevi YOK.

## Mimari Kararlar

- Saatlik merkezi motor. Beş dilim `advanceHourStep`'ten çağrılır. Hesaplar saatlik adımın sonunda sabit sırada yapılır: ritim, fiyat kontrolü, kriz tetikleme, söylenti yayma, takvim/mevsim. Sıra `nextRand` çağrı sırasını deterministik tutar.
- Fiyat motoru merkez. `priceEngine.ts` fiyat indeksini, kıtlık gün sayısını, karaborsa durumunu ve huzursuzluğu yönetir. Kriz ve söylenti dilimleri bu değerleri okur; festival dilimi fiyatı ve suçu çarpanla değiştirir. Başlangıç fiyat çapası olarak `REGIONAL_ECONOMY_TARIFF` yeniden kullanılabilir.
- Faz saatten türetilir, saklanmaz. `GameCalendarState.phase` ve `phaseLabel` zaten mevcut ve `TimeHud` kullanıyor. Gerçek faz eşikleri `hourFloat`'a göre: `night` = hourFloat küçük 5.0 VEYA 20.5'ten büyük-eşit; `dawn` = 5.0-7.0; `dusk` = 17.5'ten büyük-eşit; aksi `day`. Faz adları `DayPhase`: `night`, `dawn`, `day`, `dusk`. Şehir ritiminin kendi türetilmiş sahne alanı (pazar/öğlen/akşam/gece) eklenecekse bu mevcut `phase`'ten ayrı, saatten türetilen ve saklanmayan ikinci bir değerdir. Gece aydınlatma ile senkron `getDayNightLighting` üzerinden; fener 17.45'te güçlenip 19.35'te tam yanıyor.
- Hafta günü yok; "Pazar sabah kurulur" belirsiz. `GameCalendarState`'te hafta günü alanı yok ve kodda "Pazar" kavramı yok. İki okuma var: (a) `Pazar` = pazaryeri, her gün sabah kurulur; (b) `Pazar` = Pazar günü, haftada bir. Kullanıcının "Günlük ritim" çerçevesi ve "sabah kurulur, öğlen kalabalıklaşır" akışı (a)'yı daha olası kılar, ama netleştirilmeli. Hafta günü gerekiyorsa `day`'den `day % 7` ile türetilir; `day` 1'den başlar; `getGameCalendar`'a `weekday`/`isSunday` eklenebilir.
- Yeni state alt nesnelere. Yeni alanlar `SettlementSimState` üzerinde veya ayrı modül nesnelerinde tutulur. Her yeni alan `createInitialWorldEconomy()` içinde başlangıç değeri alır. Kod şu an in-place mutasyon kullanıyor; immutability kullanılmıyor.
- React entegrasyonu. `App.tsx` world'ü `economyRef` (useRef) içinde tutar; `stepWorldEconomy(economyRef.current, ...)` in-place mutasyon yapar; adım `advanced` dönerse `setEconomyVersion(v => v + 1)` ile yeniden render tetiklenir. `economyVersion` bir `useState` sayacıdır. `setState` ile world tutulmaz; `setEconomyVersion` tek render tetikleyicisidir.
- WorldEventKind genişletme. Mevcut sekiz türe eklenecek yeni türler bu belgenin dilimlerinde listelenir. `WorldEventsPanel`'de default case korunur. `WorldEvent`'e opsiyonel alanlar eklenebilir; kayıt sistemi olmadığı için geriye uyumluluk sorunu yoktur.
- Kronoloji sınırlı. `events` dizisi `unshift` ile eklenir; `if (state.events.length > 80) state.events.length = 80`. Sık üretilen yeni olaylar eski kayıtları silebilir; pano filtresiyle hafifletilir. Sınırın kendisi değiştirilmez. Adım sayısı `stepWorldEconomy`'deki `guard < 240` ile sınırlıdır; bu ayrı bir güvenliktir.
- Modül ayrımı. Her dilim kendi dosyasında; `economySimulation.ts`'e yalnızca tip genişletme ve ince çağrı eklenir. Dosya zaten büyük.

## Veri Modeli

Aşağıdakilerin tamamı YENİ ve EKLENECEK; mevcut kodda yok. Kökeni mevcut alanlarla işaretlendi. Aralıklar öneri. Hiçbiri kayıtlanmıyor.

Dilim 1 — Günlük ritim:
- `settlement.crowdLevel`, number 0..100, `SettlementSimState`, başlangıç 50, ritim modülü yazar, `TimeHud` ve harita okur. (YENİ; mevcut değil.)
- `settlement.patrolStrength`, number 0..100, `SettlementSimState`, başlangıç 0, ritim modülü yazar, harita ve kriz modülü okur. (YENİ; mevcut değil.)
- Sahne (pazar sabahı/öğlen/akşam han/gece kapanma), türetilmiş enum, saklanmaz, saatten türetilir. (YENİ; mevcut `DayPhase`'ten ayrı.)
- `WorldEventKind`'a opsiyonel `curfew`. (YENİ; mevcut değil. Bu adın kodda olmadığı doğrulandı.)

Dilim 2 — Fiyat motoru:
- `settlement.priceIndex`, number 0.5..8.0, başlangıç 1.0, `priceEngine` yazar, `CityDetailView` ve `HexInspectorPanel` okur. (YENİ.)
- `settlement.shortageDays`, number 0+, başlangıç 0, `priceEngine` yazar. Kıtlık süresi. (YENİ. Kesin ad `shortageDays`.)
- `settlement.blackMarketActive`, boolean, başlangıç false. (YENİ.)
- `settlement.unrest`, number 0..100, başlangıç 0, kriz ve fiyat modülleri okur/yazar. Huzursuzluk; karaborsa ve isyan öncüsü. (YENİ.)
- `settlement.stockTrend`, number -1/0/1 veya eğim, başlangıç 0, `priceEngine` yazar. (YENİ.)
- `WorldEventKind`'a `price_shock`, `black_market`, `riot`. (YENİ.)

Dilim 3 — Söylenti ağı:
- `WorldEconomyState.rumors`, dizi; her öğe `originSettlement`, `targetSettlement`, `eventId`, `bornMinutes`, `arrivedMinutes`, `exaggeration` 1..4, `knownIn` dizi. Başlangıç boş. (YENİ.)
- `WorldEvent`'e opsiyonel `isRumor` boolean ve `distortion` number. (YENİ.)
- `WorldEventKind`'a `rumor`. (YENİ.)

Dilim 4 — Şehir krizleri:
- `settlement.crisisState`, nesne: `type` (`none` veya `plague` veya `fire` veya `crime_wave` veya `refugees`), `startMinutes`, `severity` 0..100. Başlangıç `none`. (YENİ.)
- `settlement.refugeeCount`, number 0+. (YENİ.)
- `settlement.structuresDamaged`, number 0..100, yangın için. (YENİ.)
- `WorldEventKind`'a `plague`, `fire`, `crime_wave`, `refugees`. (YENİ.)
- Mevcut tetikleyiciler `illnessRatePct`, `medicinalHerbStock`, `crimeRate`. (VAR.)

Dilim 5 — Takvim ve festivaller:
- `GameCalendarState`'e opsiyonel `festivalId`, string. (YENİ; mevcut değil.)
- `WorldEconomyState.festivalModifiers`, dizi; her öğe `untilMinutes`, `priceMod`, `crimeMod`. (YENİ.)
- `WorldEconomyState.knownFestivals`, dizi. (YENİ.)
- `GuildQuest`'e opsiyonel `seasonal`, boolean. (YENİ; mevcut `GuildQuest`'te yok.)
- `WorldEventKind`'a `festival`. (YENİ.)

## Dilimler

Her dilim: amaç, dosyalar, yeni state, yeni event, UI, doğrulama, efor. Satır tahminleri kaba; mevcut kod satır sayısına göre yorumlanmalı.

### Dilim 1 — Günlük Ritim

Amaç: Saatlik adımla senkron gün/gece döngüsü, kalabalık, kapı kapanması, devriye; mevcut gece aydınlatmasını insan hareketiyle bağlamak. Pazar sabahı kurulur, öğlen kalabalıklaşır, akşam han dolar, gece kapılar kapanır, devriye dolaşır.

Dosyalar: yeni `src/cityDailyRhythm.ts`; `economySimulation.ts` (`SettlementSimState`, `advanceHourStep`, `WorldEventKind`); `nightLighting.ts`; `livingAtmosphereRender.ts` (kalabalık çizimi; mevcut `drawRuralWorkers`, `drawWildlifeHerds`, `drawSeasonalWeatherAndRoads` korunur; `drawCityCrowd` adı kodda yok, eklenecekse yeni olacak); `App.tsx` render zinciri; `TimeHud.tsx`.

Yeni state: `settlement.crowdLevel`, `settlement.patrolStrength`; türetilen sahne saklanmaz; opsiyonel `curfew` event.

Yeni event kind: opsiyonel `curfew`. Mevcut `civic` kullanılabilir; `civic` üretimi değişmez.

UI: `TimeHud`'da mevcut faz rozetinin yanına sahne ve kalabalık; haritada kalabalık; gece devriye göstergesi. Mevcut `phase`/`phaseLabel` gösterimi korunur.

Doğrulama senaryosu: Hız 500'de (en yüksek `GameSpeed`) iki oyun günü ilerlet; faz geçişleri gerçek eşiklerde (5.0/7.0/17.5/20.5) oluyor; pazar sabahı, öğlen, akşam han, gece kapanması sırayla görülüyor; `lanternIntensity` ile senkron; gece `patrolStrength` artıyor; performans mevcut kare süresine göre kabul edilebilir.

Efor: orta, yaklaşık 250-350 satır.

### Dilim 2 — Fiyat Motoru

Amaç: Stoğa bağlı fiyat indeksi; ambarda tahıl azalınca ekmek pahalanır; uzun kıtlık önce huzursuzluğa, sonra karaborsaya, sonra isyana gider. Stok ve mutluluk zaten var; eksik halkın bunu hissetmesi.

Dosyalar: yeni `src/priceEngine.ts`; `economySimulation.ts` (`SettlementSimState`, `advanceHourStep`); `HexInspectorPanel.tsx`; `CityDetailView.tsx`; `TimeHud.tsx`.

Yeni state: `settlement.priceIndex`, `settlement.shortageDays`, `settlement.blackMarketActive`, `settlement.unrest`, `settlement.stockTrend`. Fiyat `stocks.tahil`, `foodDaysCover`, `happiness`, `stockTrend`, mevsim ve festival çarpanından türetilir.

Yeni event kind: `price_shock`, `black_market`, `riot`.

UI: `CityDetailView` fiyat satırı ve stok trendi; `HexInspectorPanel` fiyat/stok; `TimeHud` huzursuzluk göstergesi; `WorldEventsPanel` kıtlık uyarıları.

Doğrulama senaryosu: `stocks.tahil` elle düşürülünce `priceIndex` artar, ekmek pahalanır; kıtlık `shortageDays` birikir; önce `unrest`, sonra `blackMarketActive`, en son `riot` event'i tetiklenir; aynı `rngState` başlangıcı ve aynı girdiyle aynı sonuç çıkar. Kıtlık `happiness` düşüşü mevcut `scarcityPressure` mantığını bozmaz.

Efor: büyük, yaklaşık 500-700 satır.

### Dilim 3 — Söylenti Ağı

Amaç: Olay anında her yerde bilinmesin; haber kervanla ve yolcuyla taşınsın, bazen yolda abartılsın veya çarpıtılsın. Örnek: handa "Söğütçay yolunda 30 goblin görmüşler", gerçekte 8.

Dosyalar: yeni `src/rumorNetwork.ts`; `economySimulation.ts` (`WorldEvent` genişlet, `pushWorldEvent` sarmala, `propagateRumor`); `WorldEventsPanel.tsx`; `CityDetailView.tsx` (handa söylenti satırı). `camp_rumor` lonca göreviyle uyumlu olmalı, çelişmemeli.

Yeni state: `WorldEconomyState.rumors`; `WorldEvent`'e opsiyonel `isRumor`, `distortion`. Kervan varış süresi ve `routeDanger` yayılımı belirler; `exaggeration` abartı çarpanı.

Yeni event kind: `rumor`.

UI: `WorldEventsPanel` rozeti (söylenti, doğrulanmadı, abartılı); kaynak ve hedef yerleşim; AI anlatıcı için tüketilebilir veri çıktısı. AI anlatıcının kendisi kapsam dışı.

Doğrulama senaryosu: Bir `raid` olayı sonrası hiçbir şehir anında haberdar olmaz; gecikme kervan süresi kadardır; haber kervan yolu tehlikesinde gecikir veya kaybolur; başlık `exaggeration` ile abartılı gelir; sonunda doğru olay `camp_confirmed` benzeri doğrulamaya dönüşebilir.

Efor: orta, yaklaşık 300-400 satır.

### Dilim 4 — Şehir Krizleri

Amaç: Hastalık salgını, yangın, hırsızlık dalgası, baskından kaçan köylülerin sığınması.

Dosyalar: yeni `src/cityCrises.ts`; `economySimulation.ts` (`SettlementSimState`, `advanceHourStep`, `WorldEventKind`); `HexInspectorPanel.tsx`; `WorldEventsPanel.tsx`; `TimeHud.tsx`.

Yeni state: `settlement.crisisState` (`type`, `startMinutes`, `severity`); `settlement.refugeeCount`; `settlement.structuresDamaged`. Tetikleyiciler mevcut `illnessRatePct`, `medicinalHerbStock`, `crimeRate`, `unrest`, kervan/goblin baskını, mevsim. Salgın `medicinalHerbStock` yükselince kısalır, düşünce uzar. Hırsızlık dalgası `crimeRate`'i somut olaya dönüştürür. Mülteci nüfusu ve stok baskısı ekler.

Yeni event kind: `plague`, `fire`, `crime_wave`, `refugees`. Baskın mevcut `raid` ile birlikte.

UI: kriz rozeti, süre sayacı, `WorldEventsPanel` filtresi, kriz uyarısı.

Doğrulama senaryosu: `illnessRatePct` yükselince salgın tetiklenir; `medicinalHerbStock` sıfırlanınca salgın uzar; `crimeRate` eşik aşınca somut hırsızlık olayı; baskın sonrası mülteci `refugeeCount` artar; kriz bitince `crisisState.type` `none` olur.

Efor: büyük, yaklaşık 450-600 satır.

### Dilim 5 — Takvim ve Gelenekler

Amaç: Hasat bayramı, kış gündönümü, elflerin konsey toplantısı. Bu günlerde ticaret ve suç oranı değişir, yeni görevler açılır.

Dosyalar: yeni `src/festivals.ts`; `gameTime.ts` (`GameCalendarState`'e opsiyonel `festivalId`, hafta günü türetimi); `economySimulation.ts`; `guildSimulation.ts` (`GuildQuest`'e `seasonal`, `maybeSpawnFestivalQuest`); `GuildPanel.tsx`; `TimeHud.tsx`. Mevcut mevsim geçişi `season_change` korunur.

Yeni state: `GameCalendarState.festivalId`; `WorldEconomyState.festivalModifiers` (`untilMinutes`, `priceMod`, `crimeMod`); `WorldEconomyState.knownFestivals`. Hasat bayramı sonbahar mevsimine, kış gündönümü kış mevsimine bağlanabilir; mevcut `season_change` olayı üzerine kurulur. Elf konsey toplantısı festival listesine sabit bir gün olarak eklenir. Hafta günü `day % 7`. Pazar işareti Dilim 1 ile paylaşılır.

Yeni event kind: `festival`.

UI: `TimeHud` festival ikonu ve yaklaşan tarih; `GuildPanel` sezonluk görev; `WorldEventsPanel` festival kaydı; fiyat/suç sapması gösterimi.

Doğrulama senaryosu: Festival gününde `priceMod` ve `crimeMod` uygulanır, ticaret hacmi değişir; gün bitince modifier `untilMinutes` ile sıfırlanır; `maybeSpawnFestivalQuest` festival görevi açar; kış gündönümü ve hasat bayramı doğru günde tetiklenir.

Efor: orta, yaklaşık 250-350 satır.

## Bağımlılık Sırası

researcher ve planner konsensüsü olan sıra; her sonraki dilim öncekinin state'ini kullanır.

- Önce Dilim 2 (Fiyat Motoru). Her şeyin temeli: kıtlık, karaborsa, isyan ve festival fiyat etkisi fiyatı gerektirir.
- Sonra Dilim 1 (Günlük Ritim). Bağımsız tamamlanabilir; krizlerin "nerede, ne zaman" sahnesini kurar; Pazar sinyali (pazaryeri sabahı veya Pazar günü, bkz. Mimari Kararlar) Dilim 5'te kullanılır. Gece aydınlatması mevcut, bağlamak kolay. Ancak fiyat önce kurulursa ritim kalabalığı ticareti de etkiler.
- Sonra Dilim 4 (Krizler). `pushWorldEvent` üretimine dayanır; `unrest`, `happiness`, `illnessRatePct`, `crimeRate`, kervan baskını verisiyle tetiklenir; `priceIndex`'i etkiler.
- Sonra Dilim 3 (Söylenti). Gerçek olay (kriz, raid, festival, `price_shock`) üretilmeden yayılacak bir şey olmaz; kervan altyapısı kullanır.
- Sonra Dilim 5 (Takvim ve Festivaller). 1-4'ün üstünde katman: festival hem fiyat, hem suç, hem görev etkiler. `season_change` zaten var.
- Kullanıcının anlatı sırası (ritim, fiyat, söylenti, kriz, takvim) uygulama sırası değildir; fiyat ve veri önce, sunum sonra.

## Determinizm ve Performans Kuralları

- RNG. Yeni rastgelelik yalnızca `nextRand(state)` üzerinden; `Math.random` yasak. `nextRand` `state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0; return state.rngState / 4294967296`. Yeni RNG çağrıları `advanceHourStep` gövdesinin sabit bloğunda, kesin sırada yapılır; sıra değişince determinizm bozulur.
- Hesap sırası. Yeni hesaplar saatlik adımın sonunda sabit sırada: ritim, fiyat, kriz, söylenti, takvim. Olay-tetiklemeli olanlar ilgili olayın kendisinde.
- Mutasyon. Kod şu an in-place mutasyon kullanıyor; world `economyRef`'te. Yeni modüller `SettlementSimState` ve alt nesneleri yerinde günceller; `setEconomyVersion` render tetikleyicisi `stepWorldEconomy` dönüşüyle yönetilir; immutability kullanılmıyor.
- Kayıt uyumluluğu. Şu an kayıt sistemi yok; kural ileriye dönük. Kayıt ileride eklenirse yeni alanlar `?? varsayılan` ile okunmalı, eksik alan `undefined`'a düşmemeli; migration fonksiyonu önerilir. Bu durumda eski kayıtlar çalışsın diye toleranslı okuma.
- Maliyet. `stepWorldEconomy` her 60 dk çağrılır; tek çağrıda en fazla 240 adım (`guard < 240`). Fiyat saatlik, şehir başına sabit küçük iş; söylenti ve kriz olay-tetikli veya günlük seyrek; `crowdLevel` saatlik tek geçiş. `stepWorldEconomy`'deki `guard` korunur. FPS düşüşüne karşı UI çizimi `economyVersion` ile sınırlanır.
- Olay kronolojisi. `unshift` + 80 sınır korunur; sık üretilen olaylar eskileri siler; pano filtresiyle hafifletilir.
- Kapsam. AI anlatıcı verisi sağlanır ama AI katmanı kurulmaz.

## Risk Tablosu

- Risk: `economySimulation.ts` zaten büyük ve in-place mutasyon; yeni mantık eklenirse regresyon yüzeyi genişler. Etki: mevcut mutluluk/suç sabitlerine dokunmak nüfus dengesini bozar; `scarcityPressure` değişirse bozulur. Azaltma: her dilim ayrı modül; `advanceHourStep`'e yalnız ince çağrı; sabitler ayrıca test et.
- Risk: RNG sırası kayarsa determinizm bozulur. Etki: tekrar üretilemez sonuç. Azaltma: RNG çağrıları sabit blokta; `nextRand` yalnız; sıra testi.
- Risk: `WorldEventKind` genişletmek UI'ı bozar. Etki: `WorldEventsPanel` hata. Azaltma: default case; rozetler; eksik alan toleransı.
- Risk: Saatlik maliyet ve hız 500. Etki: FPS düşüşü. Azaltma: O(1) şehir başına; olay-tetikli; `guard`; render `economyVersion`.
- Risk: Olay listesi 80 sınırlı. Etki: yeni olaylar eskileri siler. Azaltma: seyrek üretim; pano filtresi; sınırı değiştirme.
- Risk: Kayıt sistemi yok varsayımı. Etki: ileride save eklenirse uyumsuzluk. Azaltma: toleranslı okuma; migration; `??` varsayılan.
- Risk: `gameTime.ts` faz eşikleriyle şehir sahnesi karışabilir. Etki: yanlış kalabalık/devriye. Azaltma: `phase` ve türetilen sahneyi ayrı tut; eşikleri test et.
- Risk: Salgın ve kıtlık etkileşimi feedback loop. Etki: çökme veya patlama. Azaltma: severity üst sınırı; `clamp`; `unrest`/`priceIndex` aralıkları.
- Risk: Büyük dosyalar `CityDetailView.tsx`, `caravanAnimation.ts`. Etki: okunurluk. Azaltma: yeni mantık ayrı modüle; kervan animasyonu ekonomiye doğrudan bağlama.
- Risk: Lonca görevleriyle çakışma. Etki: `camp_rumor`, `major_defense`, `openCaravanEscortQuest`. Azaltma: `seasonal` ve kriz görevlerini mevcut kurallara ekle; `major_defense` üretimini Dilim 4'te ele al.
- Risk: Küçük dosya yazım hataları ve kod sayfası. Etki: kalite. Azaltma: Türkçe doğru karakter; UTF-8; lint.

## Aşamalı Teslim

- MVP: Dilim 2 + Dilim 1. Bitti kriteri: günlük ritim fazları doğru geçiyor; kalabalık ve devriye çiziliyor; `priceIndex`, `shortageDays`, `blackMarketActive`, `unrest` çalışıyor; tahıl düşünce ekmek pahalanıyor; fiyat shock tetikleniyor; iki gün senaryosu ve performans kontrolü geçiyor. Kıtlık zinciri MVP'nin özü; kullanıcının "stok ve mutluluk var, halkın bunu hissetmesi eksik" sorununu çözer.
- v1: MVP + Dilim 4 + Dilim 3. Bitti kriteri: salgın, yangın, hırsızlık dalgası, mülteci tetikleniyor ve kapanıyor; `medicinalHerbStock` etkisi çalışıyor; `crimeRate` somut olaya dönüşüyor; söylenti kervanla gecikmeli ve abartılı yayılıyor; hiçbir şehir anında haberdar olmuyor; `camp_rumor` ile uyumlu; AI anlatıcı verisi hazır.
- v2: v1 + Dilim 5. Bitti kriteri: hasat bayramı, kış gündönümü, elf konsey toplantısı; festival `priceMod`/`crimeMod`; `seasonal` lonca görevi; modifier `untilMinutes` ile sıfırlanıyor; `festival` event'i; `GameCalendarState.festivalId`.
- Sıralama teknik önce, sunum sonra; MVP fiyat motoru + ritim; AI anlatıcı hiçbir aşamada zorunlu değil.

## Açık Sorular

- Kıtlık eşikleri: `shortageDays`, karaborsa ve `riot` için kaç oyun günü? (öneri: 5 gün huzursuzluk, 15+ gün karaborsa/isyan; sayı karar verilmeli.) Karaborsa `shortageDays` mu `priceIndex` ile mi tetiklenir?
- `unrest` artış hızı ve formülü nedir? `stockTrend`, `priceIndex`, `crimeRate` ne kadar etkiler; kriz `severity` `unrest` üzerinde ne kadar işler?
- Söylenti `exaggeration` ölçeği 1..4 mu, 0..5 mi? Abartı hangi mekanizmayla (kervan yolu tehlikesi, yolcu tipi) belirlenir; söylenti ne kadar sonra doğrulanır?
- Festival takvimi sayıları: hasat bayramı hangi `day`, kış gündönümü hangi `day`, elf konsey toplantısı hangi `day` veya `season`?
- Salgın: `medicinalHerbStock` salgını nasıl kısaltır; `illnessRatePct` hangi eşikte `plague` tetikler; `medicinalHerbStock` sıfırlanınca severity nasıl büyür?

*Belge orkestratör tarafından yeniden yazıldı; reviewer denetim bulguları uygulandı. Kod satır referansları kontrol zamanında doğrulandı.*

---

## Uygulama durumu (güncel)

Bu plandaki beş dilim uygulandı:

- **Fiyat motoru**, **huzursuzluk ve isyan zinciri**, **krizler** (salgın, yangın, hırsızlık dalgası, karaborsa, mülteciler) ve **şenlikler** `src/cityLife.ts` dosyasında.
- **Söylenti ağı** `src/rumorNetwork.ts` dosyasında.

Günlük ritim ayrı bir dilim olarak yazılmadı; gece kapanan işler ve gece aydınlatması mevcut sistemlerde zaten var. Ayrıntılı ve güncel anlatım için **[yasayan-dunya-sistemleri.md](yasayan-dunya-sistemleri.md)** dosyasına bakın.
