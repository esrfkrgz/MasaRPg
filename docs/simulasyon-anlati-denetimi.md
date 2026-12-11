# Simülasyon → anlatı denetimi (2026-12-10)

Soru: simülasyonun hesapladığı ama anlatıcıya, NPC konuşmasına ya da oyuncu mekaniğine hiç ulaşmayan değerler hangileri?
Kural: yalnızca karakterin gördüğü, duyduğu, kokladığı ya da birinin ona söyleyebileceği şey anlatıya girer (sis perdesi, `docs/dunya-lore.md`). Sayı anlatıcıya gitmez, his ve söz gider.

Bugün yapılanlar kapsam dışı: mazgal değerleri (`cellSenses`, "ÇEVRENİN HİSSİ") ve yerleşime yaklaşma işaretleri (`approach.ts`).

**Durum (2026-12-10 akşam):** A, B, C ve D parçaları yapıldı. Balık stoğu için ayrı bir balık tutma eylemi yok; stok yalnızca balıkçının konuşma konusu olarak çıkıyor. Yeni dosyalar: `src/narrator/npcTopics.ts` (konuşma konuları) ve `src/narrator/roadTraffic.ts` (yoldaki kervanlar).

## Zaten bağlı olanlar (dokunmaya gerek yok)

| Değer | Nereye ulaşıyor |
|---|---|
| Hava (`economy.weather`) | Brifte etiket; yürüme hızı (`movePenalty`), ihtiyaçlar (soğuk, sıcak, yağmurda yorgunluk), iz takibi |
| Şehir krizleri, şenlik, huzursuzluk, yiyecek, ekmek fiyatı | `describeCityState` ("ŞEHRİN HÂLİ"), pazar fiyatları, görev motoru |
| Söylentiler (`rumors`) | Yerleşimin içindeyken "ŞEHİRDE KONUŞULANLAR" (en fazla 4) |
| Herkesin bildiği gerilimler, ün | Brif ("HERKESİN BİLDİĞİ GERİLİMLER", "SENİN BURADAKİ ÜNÜN") |
| NPC ruh hâli | Krizler, huzursuzluk ve salgın NPC'nin ruh hâlini etkiliyor (`npcLife.ts`) |
| Yaban hayvanı açlığı ve saldırganlığı | Saldırı olasılığı (`actions.ts`) |
| Kamp saldırganlığı | Gizli yürürken goblin karşılaşma olasılığı |
| Gezgin NPC'ler, lonca, hikâye zincirleri | `town.ts`, `trails.ts`, `guildPlayer.ts`, `secrets.ts` |

## Boşluklar (öncelik sırasıyla)

### 1. NPC'lerin "konuşma konuları" yok (en büyük boşluk)
- **Değer:** şehrin söylentileri, NPC'nin kendi derdi (`npcLife` içindeki `concerns`), kişiler arası ilişkiler ve flörtler (`npcSocial`, gizli olmayanlar), hasat yılı (`harvest`), mülteciler (`refugees`), yeni doğanlar (`notables`).
- **Şu an:** NPC kartında yalnızca "buradaki söylentiler" diye genel bir söz var; içerik yok. Söylentiler şehir geneli bir liste olarak duruyor, kimin neyi bildiği belli değil. Dert ise yalnızca "bir şeye canı sıkkın" diye geçiyor.
- **Nasıl çıkmalı:** NPC kartına bir `KONUŞMA KONULARI` alanı (2–3 madde). Mesleğe göre süzülür: çiftçi hasadı ve kuraklığı, tüccar fiyatı ve kervanları, muhafız goblinleri ve suçu, meyhaneci dedikoduyu bilir. Dert, güven belli bir eşiği geçince açık açık söylenir.
- **Örnek söz:** *"Bu yıl buğday cılız çıktı, kuzey ovasında yağmur yüzü görmedik. Ekmeğe bir zam daha gelir, görürsün."* / *"Demirci'nin oğlu her akşam değirmencinin kızının kapısında; babası duyarsa kıyamet kopar."*
- **Emek:** orta (npcMind.ts ve town.ts'e bir yardımcı fonksiyon).

### 2. Yoldaki NPC'ler (devriye, yolcu, kervancı) hiçbir haber taşımıyor
- **Değer:** devriyenin ya da yolcunun geldiği yerleşimin söylentileri (`getSettlementRumors(origin)`), yol tehlikesi (`routeDanger.isDangerous`).
- **Şu an:** yolcunun kartında "yolda duydukları" yazıyor ama içi boş. Yerleşimin dışındayken oyuncu hiçbir söylenti duymuyor.
- **Nasıl çıkmalı:** konuşma konuları alanının yoldaki hâli (1–2 söylenti, kaynağı köken yerleşimi). Devriye, tehlikeli yolu uyarı olarak söyler.
- **Örnek söz:** *"Söğütçay yolundan gitme bu hafta; iki kervan soyuldu, kulak kesik goblinler görülmüş."*
- **Emek:** küçük (1. madde yapılınca).

### 3. Yoldaki kervanlar görünmüyor
- **Değer:** `activeShipments` (hangi yolda, nerede, ne taşıyor, koruması var mı).
- **Şu an:** kervanlar haritada çiziliyor ama anlatıcı ve oyuncu mekaniği onları hiç bilmiyor. Oyuncu bir kervanın yanından geçse bile brifte yer almıyor.
- **Nasıl çıkmalı:** görüş alanındaysa "GÖRÜNEN YOLCULAR" satırı; görüş dışındaysa iz ("taze tekerlek izi, at gübresi"). Kervanla konuşmak, birlikte yürümek ya da kervanın taşıdığı söylentiyi duymak mümkün olur. Tehlikeli yolda soyulmuş bir kervanın kalıntısı da görülebilir.
- **Örnek söz:** *"Doğuda, yolun kıvrımında üç arabalık bir kervan ağır ağır ilerliyor; yanında mızraklı iki muhafız var."*
- **Emek:** orta.

### 4. Orman yangını ve yanık arazi anlatıda yok
- **Değer:** `nature.wildfire` (yer, süre), `nature.burned` (küllü mazgallar).
- **Şu an:** yalnızca söylenti olarak var. Yangının yanındaki ya da yanmış ormandaki oyuncu bunu hissetmiyor.
- **Nasıl çıkmalı:** "ÇEVRENİN HİSSİ" satırına duman kokusu, gökte kızıllık; yanık mazgalda kül, kararmış gövdeler ve av yok. Mekanik olarak, yangın mazgalına girmek tehlikeli olsun, yanık arazide otlar toplanamasın.
- **Örnek söz:** *"Kuzeybatıdan ağır bir duman kokusu geliyor; gökyüzünün o yanı turuncuya çalmış."*
- **Emek:** küçük.

### 5. Kriz ve tehdit kapıdaki muameleyi değiştirmiyor
- **Değer:** salgın, isyan, goblin tehdidi (`threatDays`, yakındaki kampın `stage` değeri), şenlik.
- **Şu an:** kapı sorgusu (`checkEntry`) yalnızca oyuncunun ününe ve partisine bakıyor.
- **Nasıl çıkmalı:** salgında karantina (giriş zorlaşır ya da şifacıya muayene), goblin tehdidinde kapı daha sıkı, şenlikte daha gevşek, isyanda kapı kapalı. Kapı muhafızı sebebini söyler.
- **Örnek söz:** *"Bugün kimse girmiyor yabancı. İçeride öksürük var, şifacı izin vermeden kapı açılmaz."*
- **Emek:** küçük.

### 6. Suç oranı oyuncuya hiç dokunmuyor
- **Değer:** `crimeRate`, `crime_wave` krizi.
- **Şu an:** hiçbir yerde kullanılmıyor.
- **Nasıl çıkmalı:** suç yüksekse pazarda ya da meyhanede yankesici riski (kese hafifler, algı zarı ile fark edilir), gece sokaklarda tekinsizlik. Muhafızlar daha sık görülür.
- **Örnek söz:** *"Pazar kalabalığında biri omzuna sürtünüp geçti; kesene uzanan bir el mi hissettin?"*
- **Emek:** küçük.

### 7. Mülteciler şehirde görünmüyor
- **Değer:** `refugees` (nereden, nereye, kaç kişi).
- **Şu an:** söylenti olarak var ve huzursuzluğu artırıyor, ama şehrin hâlinde sığınan köylüler yer almıyor.
- **Nasıl çıkmalı:** "ŞEHRİN HÂLİ" satırına bir parça; mültecilerden biri konuşulabilir bir kişi olur (köyünde ne gördüğünü anlatır).
- **Örnek söz:** *"Kapının dibinde bohçalarıyla yere çökmüş köylüler var; çocuklardan biri Yeşilköru'nun yandığını anlatıyor."*
- **Emek:** küçük.

### 8. Hava yalnızca etiket olarak gidiyor, mekanikle uyumsuz kalabiliyor
- **Değer:** `WEATHER_META` (`movePenalty`, `foragingMult`) ve mevsim soğuğu (`playerWorld.ts`).
- **Şu an:** brifte yalnızca "HAVA: Yağmurlu" gibi bir etiket var. Motor yürüyüşü yavaşlatıp yorgunluğu artırırken anlatıcı bunu bilmiyor, bazen "rahat bir yürüyüş" anlatıyor.
- **Nasıl çıkmalı:** havanın etkisini bir his satırıyla vermek: "yağmur pelerinden içeri işliyor, yol çamur, adımlar ağır". Kar varsa iz bırakma ve takip kolaylığı.
- **Örnek söz:** *"Kar diz boyuna yaklaşmış; her adımda bata çıka ilerliyorsun, nefesin buhar oluyor."*
- **Emek:** çok küçük.

### 9. Efsane hayvanlar yalnızca görev motorunda
- **Değer:** `nature.legends` (Kör Kurt, Ak Geyik gibi), görülme sayısı.
- **Şu an:** söylenti ve görev olarak var. Efsane hayvanın bölgesinde dolaşan oyuncu özel bir iz görmüyor.
- **Nasıl çıkmalı:** yakınsa "ÇEVRENİN HİSSİ"ne özel bir iz (olağandışı büyük pençe, ağaçta beyaz tüy); avcı NPC'nin konuşma konusu.
- **Emek:** küçük.

### 10. Balık stoğu kullanılmıyor
- **Değer:** `nature.fish` (ırmak ve göl).
- **Şu an:** hesaplanıyor ama balık tutma eylemi buna bakmıyor (küçük av, `smallGame` değerine bakıyor).
- **Nasıl çıkmalı:** balık tutma verimi; balıkçı NPC'nin şikâyeti ("ağlar boş dönüyor").
- **Emek:** çok küçük.

### Düşük öncelik (sonra)
- **`settlementTrend` (büyüme ya da gerileme):** yeni inşaat ya da boş evler olarak görsel bir işaret.
- **`predatorActivity` (bölge geneli):** zaten tek tek sürülerin açlığı kullanılıyor; avcıların konuşma konusu olabilir.
- **`routeDanger` ile karşılaşma olasılığı:** şu an mazgal tehlikesi bunu kısmen karşılıyor.
- **Kampın aşaması (`stage`):** söylenti olarak zaten var (hayvan çalma, sızma). Yakın çiftliklerde kırık çit ya da boş ağıl gibi işaretler eklenebilir.

## Bağlama planı (her parça %10'un altında)

| Parça | İçerik | Tahmini kullanım |
|---|---|---|
| A | NPC konuşma konuları: şehirde mesleğe göre söylenti, dert, ilişki dedikodusu, hasat (madde 1) ve yoldaki NPC'nin taşıdığı haber (madde 2) | ~%6–8 |
| B | Yol dünyası: kervanların görünmesi ve izi, yangın ve yanık arazi, efsane hayvan izleri (madde 3, 4, 9) | ~%6–8 |
| C | Şehir mekanikleri: krize göre kapı muamelesi, yankesici riski, mülteciler (madde 5, 6, 7) | ~%5–6 |
| D | Küçükler: hava hissi satırı ve balık stoğu (madde 8, 10) | ~%2–3 |

Tahminler kaba; sayaç görünmüyor.
