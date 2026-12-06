# Yaşayan Doğa

Doğa katmanı `src/natureLife.ts` içinde. `economySimulation.ts` her 4 saatlik doğa adımında
`stepWildlifeGroups → stepForestHerbRegrowth → stepEcology → stepNatureLife` sırasıyla çalıştırır.
Durum `state.nature` (NatureState) altında tutulur; eski kayıtlarda yoksa `ensureNature` kurar.

## 1. Sürü dinamiği
- **Bölünme:** Bir geyik ya da domuz sürüsü taşıma kapasitesinin %82'sine ulaşırsa ilkbahar/yazda
  (günlük ~1/12) bölünür; sürünün %38'i yakındaki boş bir ormana yeni adla yerleşir.
  Tür başına üst sınır: geyik 4, domuz 3, kurt 2 sürü.
- **Yerel yok olma:** 40 gün boyunca 4 ve altında kalan sürü dağılır.
- **Göçmen sürüler:** İlkbaharda harita kenarından yeni bir sürü gelebilir (en az 160 gün arayla).
- **Genç kurtlar:** 9+ üyeli, iyi beslenen (fed ≥ 0,6, kurt başına ≥ 4 av) sürüden üç (12+ ise dört)
  genç kurt ayrılır; açlıktan ikiye düşen sürü dağılır.
- **Kurt göçü:** Hiç sürü kalmadıysa ve otçullar toparlandıysa ilkbaharda (günlük ~1/40) dışarıdan
  dört kurtluk bir sürü gelir: "Ormanlara yeniden kurt geldi".

### Kurt sürüsü boyu (`src/ecologySim.ts`)
- Av, menzildeki rakip sürülerle paylaşılır; `preyPerWolf` kurt başına düşen otçuldur.
- Av başarısı yoğunluk × av/kurt oranı (kışın biraz daha kolay); `fedRatio` yavaş hareketli ortalama.
- **Yılda bir batın**, ilkbaharda (yılın 40. gününden sonra): yavru = 7 × tokluk × av bolluğu × kalabalık
  çarpanı. Tok ve av bol bir yılda 5–7 yavru, kıtlıkta hiç.
- Ölüm: taban yıllık %22 + kış + açlık (tokluk < 0,55) + 10'u aşan kalabalık. Sürü 2'nin altına
  avcılıkla düşmez; lonca seyreltmesi yalnızca hedefe 16 km yakın sürüye dokunur ve 3'te durur.
- Sonuç (10 yıl, 5 tohum): sürü medyanı 5–8, tepe 9–14, kıtlık yıllarında 2–3. Geyik sürüsü
  büyüyünce kurtlar ardından büyür, kurt çoğalınca geyik azalır ve kurtlar açlıkla geriler.

## 2. Mevsimlik göç
- Otçulların bir yaylası (`summerCol/summerRow`) var: 8–28 km uzaktaki en yüksek orman/çayır hex'i.
  Yaz ve sonbaharda oraya, kış ve ilkbaharda vadiye yönelirler (`activeHome`).
- Kurtlar evlerine değil en yakın kalabalık av sürüsüne yönelir.
- Mevsim dönerken "Geyikler yaylaya çıktı" ve "Sürüler vadilere indi" haberleri düşer.

## 3. Ayı, vaşak ve küçük av
- **Kış uykusu:** Ayı kışın inine çekilir, haritada görünmez, tehdit oluşturmaz; ilkbaharda aç uyanır.
- **Sonbahar oburluğu:** Açlık artar; 35'i geçince ayı en yakın köye yönelir ve 20 km içindeyse
  arılık, ambar ya da et askısına dadanır (stok kaybı, söylenti, 12 gün sakinlik).
- **Küçük av** (tavşan, keklik) lojistik büyür; tuzakçılar ve vaşaklar azaltır.
  Küçük av azalınca aç vaşak kümeslere dadanır.

## 4. Efsane hayvanlar
| Ad | Nasıl doğar | Nasıl biter | Bağlantılar |
|---|---|---|---|
| **Tek Göz** (ak yeleli kurt önderi) | Sonbahar/kış, aç ve 3+ üyeli sürü, ~900 günde bir; dağınık kurtlar katılır (+3) | Sürü 2'ye düşerse ölür, ya da lonca öldürür | Çamlıyuva derdi "Tek Göz'ün izi", "Efsane Av: Tek Göz" |
| **Ak Geyik** | Bolluk yılında ilkbahar, en az 3 yılda bir, ~30 gün | Ormana karışır ya da kaçak avcı vurur (Yeşilkoru öfkelenir) | Yeşilkoru derdi "Ak Geyik'i koru" |
| **Kara Pençe** (yaşlı kara ayı) | 4+ baskın yapan ayıya köylüler ad koyar, ~1100 günde bir | Lonca öldürür ya da grup yok olur | Çamlıyuva derdi "Kara Pençe et askısında", "Efsane Av: Kara Pençe" |

Lonca ormanda bir efsane yırtıcıya rastlarsa görev "Efsane Av: …" adıyla, B rütbesinde ve yüksek ödülle açılır.
Haritada efsane hayvan sürünün başında daha iri, kendi renginde, hafif ışıltılı ve adıyla görünür.

## 5. Balık, kuraklık ve yangın
- **Balık stoku** ırmak ve göl için ayrı (0..1.2). Mevsime göre büyür, avlanma ile azalır;
  kıtlıkta avlanma artar, kuraklık ırmağı vurur. Söğütçay'ın et üretimi ırmak stokuna,
  Yeşilkoru'nunki kısmen göl stokuna bağlı. 0.5'in altında "Ağlar neden boş?" derdi ve söylentisi.
- **Kuraklık:** Yaz ve sonbaharda ot ve şifalı bitki yenilenmesini yavaşlatır.
- **Orman yangını:** Kuru yaz/sonbaharda (özellikle kuraklık yılında) bir orman ve komşuları yanar;
  hayvanlar %15 kayıpla kaçar, yanık hex'ler ~200 gün boyunca yavaş toparlanır.
  Yağmur yangını kısaltır. Haritada alev, kıvılcım ve duman olarak görünür.

## 10 yıllık test (harness/nature.ts)
Otçullar 9–10 grupta dengede, küçük av 0.5–0.6, balık ~0.7, Söğütçay eti ~45–48.
10 yılda: 2–5 orman yangını (kuraklık yıllarında), 3 kez Tek Göz, 2 kez Kara Pençe, 2–3 kez Ak Geyik,
ayının ~10 köy baskını.
