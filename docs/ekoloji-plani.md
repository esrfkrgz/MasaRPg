# MasaRPg Doğa / Besin Zinciri + Goblin Ekolojisi Teknik Notu

Kaynak: researcher + planner kod kanıtı + writer birleştirme + reviewer denetimi. Proje `C:\Users\esrfk\OneDrive\Belgeler\Default Project\MasaRPg`, React + TypeScript + Vite. Bu taslak **kodda doğrulanmış** gerçekleri kullanır; yeni state **YENİ/öneri + `doğrulanmalı`** işaretli. Kod bloğu yok.

## 1 Özet

Mevcut kısmi ekolojinin üzerine iki küçük katman: doğa `src/ecologySim.ts`, goblin `src/goblinEcology.ts`. Bağ: `w.count` (şu an yazılmıyor, eklenecek) çim/şifalı otu etkiler; geyik çoğalınca kurt `reproductionAcc` artar; aşırı avlanma kurt `hunger`'ını artırır, `calmUntilMinutes`'ı sıfırlar, `predatorActivity` yükseltir, kurtlar köye iner. Goblin: `population` `bandSize16-35`, `population<29`, `pop<=20→>20` + `foodStock>=11 && foodStock>=0.85*foodCapacity` `splitCamp` bölünme; `hasHobgoblin` organize lider; kış açlığı `aggression` artırır, `nextRaidCheckAt` kısaltır. Aşama `steal → infiltrate → raid`. `GuildQuestKind` ayrı; `major_defense` tanımlı ama **hiç üretilmiyor**, `WorldEventKind`'a eklenmez.

## 2 Mevcut durum

**Doğa KISMI.** Çekirdek `economySimulation.ts`; zaman `gameTime.ts` (`advanceHourStep` 60 dk, `STEP_MIN=60`, `guard<240`, `MINUTES_PER_DAY`, `DAYS_PER_YEAR=365`, `isWinter` gün≥276, `INITIAL_GAME_MINUTES`, `BASE_MINUTES_PER_REAL_SEC`, `getGameCalendar`, `GameSpeed`, `DayPhase`, `WEATHER_META.foragingMult`, kış `snow`; `nextRand` LCG; **kayıt/persistence yok**; in-place + `setEconomyVersion`, `economyRef`, `economyVersion`, `setState` yok). `WildlifeGroupState` alanları; `WildlifeKind=deer_herd|boar_sounder|wolf_pack|bear|lynx`, `wolf_pack=predator`. `w.count` hiç yazılmıyor; `wildlifeGroups` push/splice yok. `stepWildlifeGroups` ~4 h; `nearestPrey` kurt kış/gece `hunger>=50` <14 km + yol; `getPatrolCoverageAt` kaçınma; goblin kaçınma; kış+`hunger≥70` istisna; `isCalmed`. **`nearbyWildPrey` `stepWildlifeGroups`'ta YOK; `stepGoblinCamps`'ta `category==='herbivore'` ≤9.5 km; tüketmez.** `predatorActivity` 0..100; `predatorCalmedUntilMinutes`; `calmPredators` `+2.8gün`; `predatorDragActive>=45` `*0.91`; `sheltered_threat`; `predatorUrgency`; `openCaravanEscortQuest`; `wildlifeNearby`; lonca `calmUntilMinutes+4.5gün`, `hunger-36`, `aggression-28`, **count azaltılmaz**. `stepForestHerbRegrowth` ~4 h; `hexHerbRichness` 0.18..0.99; `regrowPer4h` 0.045/0.012/0.028; `consumeForestHerbs→0.28`; `medicinalHerbStock`; `dailyHerbForage`; kış 1.45; `herbTrickle`; `deliverMedicinalHerbs`; `herbUrgency`; `herbRecoveryMultiplier`; kırsal av `count` azaltmaz; `pickForestQuestHex`. **Kısmi hayvan→yemek** `et`, `shift_to_meat`, `goblin-ini`, kervan, `computeFoodDaysCover` `tahil+et*1.15`, `winter_caution`; **Slain→et yok.** `forest_herb`, `forest_beast`, `forest_predator_retreat`, `forest_predator_slain`, `maybeSpawnForestQuest`, `GuildEconomyBridge`, `camliyuva`. `WorldEventKind` 8 korunur. Önceki şehir spec `docs/sehir-simulasyon-plani.md`.

**Goblin KISMI.** `goblinCampGeo.ts`; `GoblinCampState`; **`aggression` YOK; `foodStorageNearCap` adı kodda YOK; `destroyed` YOK; `fission`/`split`/`hobgoblin`/`leader`/`organized` eşleşme yok.** `foodOverflowActive` = `SettlementSimState` `goblin-ini`, **kamp değil**; `notoriety`. `stepGoblinCamps`; `dailyNeed=0.034pop*(kış1.08)`; `dailyForage=terrain*(kış0.48)*weatherForageMult*(nearbyWildPrey1.14)`; `nearbyWildPrey` tüketmez; `foodStock` clamp; `foodStock<1.6` `starveProb` kış .16/.05; `foodStock>=11 && pop<29 && raidCount>=1`, kış-0.18, `pop<=20→>20`; `growthAcc`; `captiveAttrition`; `hungerDrive=foodStock<9?0.24:0`; `raidChance=clamp(.3+hungerDrive+(pop-20)*0.008,.26,.78)`; `nextRaidCheckAt`; `distantRaidExposure`. Kış kamp. Tek `raid`. Sıra konvoy pusu→hedef→yol/tarla/köy (sadece `sogutcay`,`basakbuku`,`camliyuva`; `Altınova`,`Yeşilkoru` surlu hariç)→`raidCount`,`notoriety`,`markRouteRaid`,`patrol`,`captives`,`foodStock`,`lootCopper`,`valuables`,`raid`,`openCampRumorQuestFromRaid`. `getCampRaidTargets`; `GOBLIN_CAMP_SORTIE_RADIUS_KM=19.5`,`GOBLIN_CAMP_WALK_RADIUS_KM=6.2`. Kamp doğuşu `trySpawnGoblinCamp`,`getEligibleGoblinCampHexes`,`nextCampSpawnCheckAt`,`nextCampId`,`length<4`,`goblin-ini population>=550`, `bandSize16-35`, `minPop220`, `foodCapacity:26`, "satellite" **uydu kamp, fission değil**. `goblin-ini`; `et`; kış `winterProd.et 8.6<winterCons.et 11.8`,`winterBroodDrag`,`hungerDrive`,`targetAggression`,`aggression`,`foodOverflowActive`,`nextGoblinRaidCheckAt`,`captives`. `WorldEventKind` 8; `raid`. `GuildQuestKind` ayrı: `standing_ears`,`camp_rumor`,`camp_confirmed`,`forest_herb`,`forest_beast`,`caravan_escort`,**`major_defense`** (hiç üretilmiyor); `openCaravanEscortQuest`,`markRouteEscorted`,`removeGoblinCamp`,`returnRescuedCaptives`,`GuildPanel`. Kayıt yok. Çakışma şehir spec: `unrest`,`rumorNetwork`,`cityCrises`,`festivals`,`priceEngine`,`major_defense`,`foodOverflowActive`,`camp_rumor`,`openCaravanEscortQuest`,`medicinalHerbStock`,`predatorCalmedUntilMinutes`,`setEconomyVersion`.

## 3 Yeni state (YENİ/öneri, `doğrulanmalı`)

**Wildlife:** `count` 2..400; `reproductionAcc` 0..1; `hunterPressure`/`hunterPressureGlobal`; `nearestCityId`. Korunur: `wildlifeGroups` ekleme/çıkarma yok; `hexHerbRichness` ayrı; `medicinalHerbStock` ayrı; `stepForestHerbRegrowth` tek-yazar.
**GoblinCampState ekleri:** `stage:'steal'|'infiltrate'|'raid'` baş `'steal'`; `aggression` 0..100; `hasHobgoblin:boolean` veya `leader`; kamp bölünme tetiği `foodStock>=11 && foodStock>=0.85*foodCapacity`; (`foodStorageNearCap` adı kodda yok); `splinterCooldownUntil`; `stolenFood`. `FISSION_THRESHOLD~30`; `HOBGOBLIN_THRESHOLD~24`. `goblinCamps.length<4`. **`foodOverflowActive` (=`goblin-ini et/capacity>=0.86`) kamp tetiği DEĞİL.** `major_defense` yalnız `GuildQuestKind`, üretici opsiyonel.

## 4 Dilimler

**D1 doğal üreme/yeme.** `src/ecologySim.ts`; `w.count`; clamp; `reproductionAcc`; herbivore `hexHerbRichness`+`medicinalHerbStock`+hava; `count↑→ot↓`; kış; `WEATHER_META`; `stepForestHerbRegrowth`. `economySimulation.ts`. Event yok. UI sonra. **L**.
**D2 kurt.** `wolf_pack`; geyik `count↑→kurt reproductionAcc+`; tavan; `predatorActivity`. **L**.
**D3 avcı baskısı.** `hunterPressure`/`hunterPressureGlobal`; kurt `hunger+`,`calmUntilMinutes=0`,patrol ters,`nearestCityId`; `predatorActivity↑`; `predator_descent`; `camliyuva`+`calmPredators` zıt. **L**.
**D4 tampon+event.** kış/hava/ot; winter regrow 0.012; `wildlife_boom`,`wildlife_famine`. `HexInspectorPanel`,`livingAtmosphereRender`,`WorldEventsPanel`. **L**.
**G1 aşama.** `src/goblinEcology.ts`; `steal` (D-dilimi `count--`,ot↓,kamp `foodStock++`; kış); `camp_rumor` eşik öncesi; `infiltrate` köy stok+`medicinalHerbStock`; `raid` mevcut; opsiyonel `major_defense`. Kış `aggression↑`,eşik düş,`nextRaidCheckAt` kısa. **L**.
**G2 bölünme.** `FISSION_THRESHOLD~30`+`foodStock>=11 && foodStock>=0.85*foodCapacity`→`splitCamp`; `population`/`foodStock` böl; `foodCapacity`; `trySpawnGoblinCamp` ayrı; `length<4`; `splinterCooldownUntil`; `goblin_fission`. **L**.
**G3 hobgoblin.** `HOBGOBLIN_THRESHOLD~24`; `hasHobgoblin`; organize `dailyForage`,`notoriety`,`nextRaidCheckAt`,raid olasılık,devriye; `goblin_leader`. **L**.
**Event/UI.** `WorldEventKind` **8 korunur** (trade_depart,trade_arrive,policy_change,season_change,stock_alert,civic,raid,quest); `predator_descent`,`wildlife_boom`,`wildlife_famine`,`goblin_fission`,`goblin_leader` **kodda yok** → mevcut `civic`/`raid`+`title/detail` ile emit, YA `WorldEventKind` genişlet (`doğrulanmalı`, sonra 8 değil); **`major_defense` hiç `WorldEventKind` kind'ı değil**, yalnız `GuildQuestKind`, üretilmiyor; `GuildPanel`; `raid`,`predatorActivity`,`camp_rumor`,`major_defense` korunur.

## 5 Sıralama

D1→D2→D3→D4→G1→G2→G3→event/UI. `stepForestHerbRegrowth` tek-yazar koru; `nextRand` sonda sabit. `setEconomyVersion` render sayacı; `advanceHourStep`; in-place.

## 6 Determinizm/uyumluluk

`nextRand` LCG `rngState`; `STEP_MIN=60`; `guard<240`; ~4 h `nextNatureStepAt`; `stepGoblinCamps` **her saat** `dtDays=1/24`, `nextRaidCheckAt` ~26 h + `nextCampSpawnCheckAt`; in-place; `setState` değil; `setEconomyVersion`; **kayıt sistemi yok**; eski veri `??`+clamp; `NaN`→clamp; `reproductionAcc`0..1; `count`2..400; `aggression`0..100; `stage` fallback `'steal'`. `WorldEventKind`8; `GuildQuestKind`; `raid`,`camp_rumor`,`major_defense`,`predatorActivity` korunur. `hexHerbRichness` hayvan tüketiminden ayrı; kırsal av count azaltmaz; `nearbyWildPrey` tüketmez; Slain→et yok. `predatorCalmedUntilMinutes`+2.8g; `calmUntilMinutes`+4.5g; `predatorDragActive>=45`. Şehir spec çakışması. Kırsal kış; `WEATHER_META`. `goblin-ini`↔kamp. `foodOverflowActive`(=`goblin-ini`) kamp tetiği değil.

## 7 Riskler

1. `w.count` yazımı `nearestPrey`,`nearbyWildPrey`,`predatorActivity` tutarsızlık; çift tüketim riski (`stepWildlifeGroups`+`stepGoblinCamps`).
2. `stepForestHerbRegrowth` tek-yazarı bozulursa `hexHerbRichness` sapar; `medicinalHerbStock` karışır.
3. `foodOverflowActive`(=`goblin-ini`) kamp tetiği değil; kamp bölünme `foodStock>=0.85*foodCapacity`; kamp `aggression`↔`goblin-ini aggression`; `major_defense` yanlışlıkla `WorldEventKind`.
4. Bölünme+`length<4`+`goblin-ini pop>=550`+`trySpawnGoblinCamp` çakışması; `splinterCooldownUntil` eksik; şehir spec `unrest`/`rumorNetwork`.
5. Kayıt yok + eski `undefined` + `NaN`; `nextRand` sırası kayarsa replay; kış `starveProb`/`growth-0.18`/`dailyNeed+1.08`/`dailyForage*0.48`; kırsal av eksikliği; `setEconomyVersion`↔`setState` karışması.

## 8 MVP / v1 / v2

**MVP:** D1+D2 (`count`,`reproductionAcc`,kurt),`stepForestHerbRegrowth` koruma; G1 `steal→infiltrate→raid`; kış `aggression`. **v1:** D3+D4,event,UI,`wildlife_*`,`predator_descent`; G2 `splitCamp`,`goblin_fission`; `major_defense`. **v2:** G3 `hasHobgoblin`,`goblin_leader`; `hunterPressureGlobal`; `predator_descent` köy; şehir spec birleşimi; kayıt opsiyonel `??`+clamp.

## 9 Açık sorular (max5, `doğrulanmalı`)

1. kamp bölünme `foodStock>=0.85*foodCapacity` eşiği + `foodStock>=11` mi; ayrı kamp alanı mı (`foodStorageNearCap` kodda yok); `foodOverflowActive`=`goblin-ini` ile senkron mu?
2. `FISSION_THRESHOLD~30`,`HOBGOBLIN_THRESHOLD~24`,`splinterCooldownUntil`,`length<4` kesin; `goblin-ini pop>=550`?
3. `hunterPressure` kaynağı: kırsal av, patrol, guild, köy; `hunterPressureGlobal`; `camliyuva`+`calmPredators` sınırı.
4. Kurt köye iniş koşulu: `hunger`,`hunterPressure`,kış,`predatorActivity`,`nearestPrey`,patrol; `predator_descent`+`sheltered_threat`.
5. `major_defense` üretimi; koşul; `GuildQuestKind`, `WorldEventKind`'a eklenmez; `raid`/`camp_rumor` sırası.

---
*Writer taslağı + reviewer düzeltmeleri uygulandı; semboller kodda doğrulandı; satır referansı kod tabanına göredir.*

## Uygulama durumu (güncel)

Bu plan uygulandı ve sonra düzeltildi. Güncel ve okunur anlatım için **[yasayan-dunya-sistemleri.md](yasayan-dunya-sistemleri.md)** dosyasına bakın. İlk sürümde bulunan ve düzeltilen sorunlar:

- Kurtların açlığı av bolken sürekli düşüyordu, bu yüzden kışın köye inmiyorlardı. Artık mevsimsel açlık korunuyor; av eksikse açlık artıyor.
- Geyikler günde ~%11 çoğalıp bir ayda tavana dayanıyordu. Artık mevsimlik doğum, otlak kapasitesi, kış kayıpları, kurt avı ve avcı baskısı var; sürüler yaz-kış döngüsüyle dengede.
- Avcılar ve lonca hayvan sayısını azaltmıyordu. Artık köy avcıları (avcı baskısı) ve öldürülen yırtıcılar sayıyı düşürüyor; av azalınca Çamlıyuva'nın et ve kürk üretimi de düşüyor.
- Goblin aşamaları tek yönlüydü ve çalma aşaması bir günden kısa sürüyordu. Artık eşikli ve geri dönüşlüler; açık baskın yalnızca baskın aşamasında yapılıyor.
- Sızmada çalınan tahıl kampa gitmiyordu. Artık kampın erzağına ekleniyor ve olay ile söylenti üretiyor.
- Bölünmede 4 kamp sınırında yeni kamp siliniyor, ana kamp yine de yarısını kaybediyordu. Artık bölünme yalnızca boş yuva varken oluyor ve yeni kamp uygun bir hexe kuruluyor.
- Hobgoblin her saat yeniden hesaplanıyor, çıkıp kaybolabiliyordu. Artık bir kez çıkıyor ve sürü erimedikçe kalıyor.
- "Büyük Savunma" görevi açılıyor ama lonca bunu işlemiyordu. Artık B sınıfı birlikler kampa saldırıyor; liderli kamp savaşta daha zor.
- Olay metinleri teknik dildeydi. Artık dünyanın diliyle yazılıyor.
