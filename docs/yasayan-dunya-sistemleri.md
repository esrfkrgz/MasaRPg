# Yaşayan Dünya Sistemleri

Bu belge, dünyanın kendi kendine işleyen doğa, goblin ve şehir sistemlerini sade bir dille anlatır. Her bölümde önce sistemin ne yaptığı, ardından hangi dosyada olduğu ve dengeyi belirleyen önemli sayılar yer alıyor.

Ortak kural: her olay başka bir sistemi etkiler ve dünyada iz bırakır. Olay günlüğüne yazılan metinler koordinat ya da kod adı değil, dünyanın diliyle yazılır; ileride yapay zeka anlatıcı da bu metinleri okuyacak.

---

## 1. Doğa ve besin zinciri — `src/ecologySim.ts`

Her 4 oyun saatinde bir çalışır ve rastgelelik kullanmaz.

**Zincir:** otlak → geyik ve yaban domuzu doğumları → kurt avı → kurtların tokluğu ya da açlığı → kurtların çoğalması ya da ölmesi.
**Avcılar:** Köylerin et ihtiyacı arttıkça (kış kürk mevsimi, Altınova'nın ete yönelmesi, aç kasabalar) avcı baskısı yükselir ve yakındaki sürüler seyrelir.
**Geri besleme:** Av azaldıkça Çamlıyuva'nın et ve kürk üretimi düşer. Kurtlar aç kalır ve köylerin kıyısına iner.

| Konu | Davranış |
|---|---|
| Otçul doğumları | İlkbaharda yoğun, yazın sürer, sonbaharda azalır, kışın durur. Sürü otlak kapasitesine (geyik ~46, domuz ~30) yaklaştıkça yavaşlar. |
| Kış | Kış kayıpları artar. Sürüler yaz sonunda en kalabalık, kış sonunda en seyrek halindedir. |
| Kurt avı | Kurt başına günde 0,012 büyük av düşer (7 kurtluk sürü yaklaşık 12 günde bir geyik avlar). Kurtlar 34 km içindeki en uygun sürüyü seçer. |
| Kurt açlığı | Mevsimsel açlık (kışın yüksek) korunur; av yetersizse açlık hızla artar. Kışın kurtlar yine köy kıyısına iner. |
| Kurt nüfusu | İyi beslenen sürü ilkbahar ve yazda yavrular (en fazla 12 kurt). Aç kalan sürü küçülür. |
| Lonca avcıları | Yalnızca yırtıcı gerçekten öldürülürse sürü 1 hayvan küçülür (kurt sürüsü 4'ün altına inmez). Ayı ve vaşak yıllar içinde yavaşça geri gelir. |
| Olaylar | Sürü %35 büyür ya da %30 küçülürse olay yazılır (sürü başına 12 günde en fazla bir kez). Nedeni de yazılır: avcılar, kurtlar, goblinler ya da kış. |
| Köye iniş | Bir yırtıcı köyün kıyısına ilk indiğinde "X Söğütçay kıyısına indi" olayı yazılır ve bir söylenti başlar. |

3 yıllık test: sürüler her yıl yazın kalabalıklaşıp kışın seyreliyor, sistem kendini sürdürüyor.

---

## 2. Goblin davranışı — `src/goblinEcology.ts`

Her kampın bir **aşaması** ve bir **saldırganlığı** (0–100) vardır.

| Aşama | Ne yapar | Ne zaman |
|---|---|---|
| Hayvan çalma | Geceleri köy ağıllarından hayvan, yoksa yaban sürüsünden av kaçırır. | Kamp tok ve sakinken. |
| Köye sızma | Geceleri köy ambarlarından tahıl ya da et çalar; çalınan erzak kampa gider. | Saldırganlık ≥30 ya da erzak azaldığında. |
| Açık baskın | Mevcut baskın sistemi (yollar, kervanlar, köyler). | Saldırganlık ≥55, liderli kamp ya da açlık. |

Aşamalar geri dönebilir: kamp doyup sakinleşince sızmaya, sonra hayvan çalmaya döner. Açık baskın yalnızca baskın aşamasında yapılır.

**Saldırganlık** kışın, açlıkta, kamp avlandığını bildiğinde, Goblin İni öfkeliyken ve her başarılı baskından sonra artar. Kamp tok ve sakin olduğunda düşer.

**Hobgoblin lider:** Kalabalık (≥28), saldırgan (≥60), adı çıkmış (≥45) ve en az 12 günlük bir kampta çıkar. Aynı anda bölgede yalnızca bir hobgoblin olabilir. Her liderin bir adı vardır (Grukk, Yarıkdiş Morg, Kör Gözlü Zarg…); ad, o an hayatta olan liderlerle çakışmayacak şekilde listeden seçilir. Sürü 12 goblinin altına inene kadar kalır. Liderli kampın etkileri:
- avı %15 daha verimli olur ve daha sık baskın yapar,
- savaşta yaklaşık 8 goblin fazlasıymış gibi zorlar,
- baskın yaptığında loncada **Büyük Savunma** ilanı açılır; B sınıfı birlikler bu ilanı alıp kampa saldırır.

**Bölünme:** Nüfusu ≥30 ve erzak deposu dolu olan kampın %40'ı ayrılır ve 5–16 km ötede, kamp kurulabilecek bir yerde yeni bir kamp kurar. Bu yalnızca boş kamp yuvası varsa olur (en fazla 4 kamp), bu yüzden nüfus kaybolmaz. Ayrılan grup köye sızma aşamasında başlar.

**Goblin İni bağlantısı:**
- Kamplardaki esirler yaklaşık 4 günde bir vadideki mağaraya götürülür; esirler İni'nin çoğalmasını hızlandırır (mevcut sistem).
- Bir kamp yok edilince İni'nin saldırganlığı +5 artar (intikam).
- İni çok saldırganken (≥70) yeni grupları daha sık dışarı salar ve bu gruplar doğrudan köylere sızmaya başlar.

---

## 3. Şehir hayatı — `src/cityLife.ts`

Hesaplar her gün saat 06:00'da yapılır ve simülasyonun deterministik rastgelelik üretecini kullanır.

**Fiyat motoru:** Her malın fiyatı ambar doluluğuna göre değişir (1,0 olağan fiyattır). Ekmek fiyatı tahıl ve etin karışımıdır.
- Ekmek pahalanınca ("pahalı" ve "iki katı" eşiklerinde) ve fiyat normale dönünce olay yazılır.
- Pahalı ekmek mutluluğu kalıcı olarak düşürür.

**Huzursuzluk (0–100):** Pahalılık, mutsuzluk, hastalık, süren krizler ve şehre sığınan mülteciler huzursuzluğu artırır; şenlikler düşürür. Elflerin huzursuzluğu daha düşüktür.
- Huzursuzluk 35'i geçince suç oranı artar.
- **Karaborsa:** Huzursuzluk ≥40 ve ekmek 1,6 katın üzerindeyken tüccarlar tahılı saklar ve fiyat daha da yükselir.
- Karaborsa dağıldıktan sonra 20 gün yeniden kurulmaz.
- **İsyan:** Huzursuzluk ≥72 olunca ayaklanma çıkar; dükkânlar yağmalanır, ölü ve yaralılar olur. İki gün sonra muhafızlar düzeni sağlar ve huzursuzluk 40 puan düşer. Aynı yerde 30 gün içinde ikinci isyan çıkmaz. Altınova'da Lord kiler ambarını açıp halka tahıl dağıtır (60 günde bir).
- **Yardım kervanı:** Bir yerde ekmek iki katına çıkınca, ambarında en çok fazlası olan komşu tahıl yollar (25 günde bir). Yardım edecek komşu yoksa Altınova'nın Lordu doğudan tahıl satın alır.

**Krizler:**
- **Salgın:** Hastalık yüksek ve şifalı ot tükenmişken başlar. Şifahaneye yeniden ot gelince biter. Loncanın ot toplama görevleri bu yüzden daha önemli hale gelir.
- **Yangın:** Yazın, açık havada ve odun deposu doluyken daha olasıdır; yağmurda nadirdir, kuraklık yılında iki kat olasıdır. Odun ve erzak kaybı ile birkaç ölüme yol açabilir. Aynı yerde 45 gün içinde ikinci yangın çıkmaz.
- **Hırsızlık dalgası:** Suç oranı yüksekken çıkar; devriyeler artınca diner.

**Hasat yılı:** Her yılın başında yılın hasadı belirlenir:

| Hasat | Olasılık | Tahıl üretimi |
|---|---|---|
| Bereketli | %20 | ×1,15 |
| Olağan | %45 | ×1,0 |
| Zayıf | %22 | ×0,8 |
| Kuraklık | %13 | ×0,6 |

Etki 60. ile 275. günler arasında geçerlidir; Yeşilkoru (orman ekonomisi) etkinin yarısını hisseder. 95. günde ekinlerin durumu duyurulur (kuraklıkta söylenti çıkar ve her yerde huzursuzluk artar), 230. günde sonuç açıklanır. Geçen yıl kötü geçtiyse kötü bir sonuç yarı yarıya yeniden çekilir, böylece üst üste kötü yıllar olur ama nadirdir. Kötü bir yıl genellikle sonbaharda pahalılık, kışın karaborsa ve birkaç isyan getirir; ertesi yazın yeni hasadıyla düzelir.

**Mülteciler:** Bir köy 3 gün üst üste goblin tehdidi altında kalırsa köylülerin yaklaşık %8'i Altınova'ya sığınır. Tehdit geçince geri dönerler.

**Şenlikler (yılın günü):**

| Gün | Şenlik | Yer |
|---|---|---|
| 21 | Bahar Şenliği | Altınova, Başakbükü, Söğütçay, Çamlıyuva |
| 140 | Yedi Dal Konseyi Şöleni | Yeşilkoru |
| 200 | Hasat Bayramı | Altınova, Başakbükü, Söğütçay |
| 232 | Av Şenliği | Çamlıyuva (ormanda av yoksa yapılmaz) |
| 300 | Kış Gündönümü Ateşleri | Bütün yerleşimler |

Salgın, isyan ya da kıtlık varsa şenlik iptal edilir ve halk öfkelenir.

---

## 4. Söylenti ağı — `src/rumorNetwork.ts`

Önemli olaylar (baskın, hayvan hırsızlığı, ambar sızması, yeni kamp, bölünme, hobgoblin, temizlenen kamp, yırtıcı inişi, salgın, yangın, isyan, karaborsa, pahalılık, mülteciler) olduğu yerde **görgü tanığı** bilgisi olarak doğar. Oradan iki yolla yayılır:

- **Kervanlarla:** Bir kervan vardığında, yola çıktığı yerde o an konuşulanları da getirir.
- **Ağızdan ağıza:** Komşu yerleşimlere birkaç günde ulaşır (Başakbükü–Söğütçay 1,5 gün, Söğütçay–Altınova 2 gün, Altınova–Çamlıyuva 3 gün, Çamlıyuva–Yeşilkoru 5 gün).

Söylenti her el değiştirdiğinde sayılar büyür ve güvenilirlik düşer: "Görgü tanığı" → "Yolculardan duyuldu" → "Kulaktan kulağa". Örneğin 27 goblinlik bir kamp, iki el sonra "70 kadar goblin" olur; iri bir hobgoblin de "insan boyunda bir goblin kral" haline gelir. Gerçek sayı her zaman saklanır, böylece anlatıcı neyin abartı olduğunu bilir ama oyuncu bilmez.

Söylentiler 18 gün sonra unutulur. `getSettlementRumors(state, yerleşim, zaman)` bir yerleşimde konuşulanları döndürür; şehir ekranındaki "Handa konuşulanlar" bölümü bu fonksiyonu kullanır.

---

## 5. Arayüz

- **Şehir ekranı:** "Pazar ve Halkın Nabzı" bölümü ekmek fiyatını, halkın havasını, süren kriz ve şenlikleri ve handa konuşulan son 4 söylentiyi gösterir.
- **Olay paneli:** Yeni filtreler eklendi: **Yaşam** (pazar, kriz, şenlik), **Doğa** (sürüler, yırtıcı inişi) ve **Tehlike** (baskın, goblin hareketleri, krizler, ambar uyarıları).

## 6. Bilinen sınırlar

- Kayıt sistemi yok; sayfa yenilenince dünya baştan başlar.
- Mevcut ekonomi oldukça bereketli. Normal bir yılda isyan ya da karaborsa nadiren çıkar; bunlar daha çok ticaret yolları kesilince ya da salgın gibi zincirleme sorunlarda görülür (stres testinde Altınova'nın tahılı kesildiğinde 10 gün içinde karaborsa, isyan ve hırsızlık dalgası çıktı).
- Lonca yırtıcı görevlerini sık açıyor; kurt sürüsü bu yüzden çoğunlukla 3–5 kurtta kalıyor.
