# Yerleşke Mekaniği

Altınova'da kurduğumuz yaşayan halk sistemi artık bütün yerleşimlerin ortak mekaniği. Goblin İni bunun dışında; goblinler kendi ekolojisiyle yaşıyor.
Motor (`npcLife.ts`, `npcSocial.ts`, `storyChains.ts`) hiçbir yerleşimin adını bilmez. Her yerleşim `src/settlements/` altında bir **paket** tanımlar, motor da yalnızca bu paketleri okur.
Yeni bir köy eklemek için şu adımlar yeter:

1. `worldData.ts` içine mekânlarını yaz.
2. `residents.ts` içine kişilerini yaz.
3. `src/settlements/<köy>.ts` içinde bir paket yaz.
4. Paketi `index.ts` listesine ekle.

## Paketin içi

| Alan | Ne işe yarar |
|---|---|
| `race` | `insan`, `elf` ya da `hayvan-soylu`. Yaşam döngüsünü ve ad havuzunu seçer. |
| `governance` | `lordluk`, `konsey`, `klan-meclisi`, `muhtarlık` ya da `ihtiyarlar`. |
| `scale` | Değerler `şehir`, `kasaba` ve `köy`. Yeni dert sıklığı şehirde ×1, kasabada ×0.8, köyde ×0.5 olur. |
| `maxOpenQuests` | Aynı anda açık en çok iş teklifi: şehirde 10–14, kasabada 9, köyde 6. |
| `life` | Irkın yaşam döngüsü: yetişkinlik ölçeği, doğurganlık, doğum sıklığı, nişan olasılığı, düğün süresi, yaşlıların ölüm riski. |
| `names` | Sahne dışı yakınlar için ad havuzu (insan, elf ya da hayvan-soylu). |
| `words` | Ortak metinlerdeki yerel sözcükler. Örneğin Altınova'da "Lordun divanına", Yeşilkoru'da "Konsey'e", köyde "muhtarın odasına". Şifacının adı, kumar yeri, düğün anlatısı ve çırağın kaybolduğu yer de buradan gelir. |
| `npcs` | Kişi ayarları: günlerini geçirdikleri mekân, kese, cinsiyet, kısa hitap ve **etiketler**. İçinde yaşadığı yerleşimden farklı bir ırktansa (Yeşilkoru'daki insan elçi gibi) `race` de buraya yazılır. |
| `concerns` | Yerleşime özgü dertler. Bunlar dünya durumuna, mevsime ya da şansa bağlıdır. |
| `goalQuests` / `goalReached` | Kişilerin hedef görevleri ve hedefe varınca dünyaya düşen haber. |
| `pairs` | Başlangıç ilişkileri. Gizli olanlar ve şehirler arası bağlar da buraya yazılır. |
| `chains` | Sırlardan doğan çok aşamalı hikâye zincirleri. |

### Ortak dertler ve etiketler

Bazı dertler her yerleşimde görülebilir. Bunları kimin yaşayacağını kişinin etiketi seçer:

- `#yolcu` yolda goblin derdini yaşar.
- `#dükkân` hırsızlık derdini yaşar.
- `#aile` yakını hastalanınca derde düşer.
- `#dar-gelir` borca girebilir.
- `#yadigar` kayıp yadigâr derdini yaşar.
- `#sevdalı` gizli mektup yazar.
- `#kavgacı` komşusuyla kavgaya girer.
- `#usta` çırağı kaybolabilen kişidir.
- `#alacaklı` borç tahsil ettirir.
- `#yetim` hiç yakını olmayan kişidir.

Hedef görevleri herkeste (`*`) çalışır.

### Irk farkları

| | İnsan | Elf | Hayvan-soylu |
|---|---|---|---|
| Yaş ölçeği | 1 | 7 | 0,9 |
| Yıllık doğum olasılığı (evli çift) | %11 | %1,2 | %15 |
| İki doğum arası | 400 gün | 30 yıl | 330 gün |
| Nişan olasılığı (mektup başına) | %60 | %10 | %70 |
| Nişandan düğüne | 35–65 gün | 150–300 gün | 25–50 gün |
| Hasta yakının ölme olasılığı | %30 | %8 | %30 |

Lider ailelerin eşleri, çocukları ve ana-babaları artık gerçek aile üyeleridir. Örneğin Lord Aldric'in karısı Leydi Elise'dir, rastgele uydurulmuş biri değildir. Sahne dışı yakınlar yalnızca eksik yerleri doldurur.
Yerleşimden ayrılan kişiler (`inactive`) flört etmez, evlenmez, çocuk sahibi olmaz ve başkalarının derdine karışmaz.
Bir kişinin hayatında birden çok zincir iz bırakabilir. Bayraklar silinmez, birbirine eklenir.

## Yerleşimler

### Altınova: lordluk, insan, şehir
- 16 kişi ve 3 zincir.
- Daha önce kurulan sistemin aynısı; yalnızca pakete taşındı.

### Yeşilkoru: Yedi Dal Konseyi, elf, şehir
- **Yeni mekânlar:**
  - Ay Avlulu Şifahane (Maelis'in şifa evi)
  - Yıldız Kulesi Arşivi (Konsey kayıtları, Büyük Yangın tutanakları)
  - Falez Limanı (kıyı tekneleri)
- **Kişiler:** 4 aile üyesine 8 sakin eklendi:
  - Bekçi Liraen
  - Kayıkçı Faendor
  - Çırak Saelith
  - Tüccar Ilvaris
  - Altınova'nın insan elçisi Merrick
  - Komutan Caeryth
  - Kaptan Nerys
  - Usta Iolen
- **Dertler:**
  - Yaz kuraklığında koru yangını.
  - Av baskısı artınca sınırda kaçak avcılar.
  - Salgın ve kış hastalığında şifa özü talebi.
  - Altınova'da kıtlık olunca insanlarla öz-tahıl ticareti. İnceltilmiş öz kaçakçılığı da bu dertten çıkar.
  - Sonbahar fırtınaları.
- **Zincirler:**
  - **Büyük Yangın'ın Külleri:** Liraen yanık tutanağı bulur, Caeryth yeminini bozmadan doğrular, söz Faendor aracılığıyla Vaeryn'e ulaşır. Sonunda Ithrael ya Konsey'e kendisi itiraf eder ya da Birinci Dal'dan çekilir ve Vaeryn vekil olur.
  - **Sessiz Ok:** Caelen'in gizli maceracılığı Bruna'nın ve Merrick'in gözüne takılır, Vaeryn şantaj yapar. Sonunda ya babası onu insan yollarının gözcüsü yapar ya da onu koruya kapatır.

### Çamlıyuva: Klan Meclisi, hayvan kulaklılar, kasaba
- **Yeni mekânlar:**
  - Morwen Ana'nın Ot Evi
  - Tabakhane ve Kürk Ambarı
  - Avcılar Locası
- **Kişiler:** 5 aile üyesine 7 sakin eklendi:
  - Hancı Bruna Ayıyürek
  - Aracı Joss Tilkikuyruk
  - Skarn Vaşakkulak
  - Tabak Ilka Geyikgöz
  - Haskel Kurtpençe
  - Haberci Nima Tavşankulak
  - Bekçi Orik Porsukdiş
- **Dertler:**
  - Av bolluğu düşünce yasak vadi.
  - Aç kurt sürüsü çite yaklaşınca saldırı.
  - Vaşakkulakların kaçak kürk fırsatı.
  - Aracılıkta elf tüccarlarıyla gerilim.
  - Kış eti hazırlığı.
  - Morwen Ana'nın salgın derdi.
- **Zincirler:**
  - **Mühürsüz Kürkler:** Ilka ve Nima kaçak kürkü görür, Haskel tuzak hattını bulur, Kaia balyaları Yeşilkoru kanalına kadar izler. Meclis'te iki sonuç olabilir:
    - Varek düşer, Skarn locadan atılır ve Vaeryn'in adı lekelenir. Morwen'in eski yemini kan dökülmesini önler.
    - Varek, Rinna'nın ikinci defterini ortaya atar ve aracılık Kurtpençe'lerden alınır.
  - **Bulanık Gözler:** Garron'un gözleri bozulur, av töreninde ilk oku ıskalar, Morwen Yeşilkoru'dan öz ister. Üç sonuç olabilir:
    - Maelis ile arası iyiyse Garron iyileşir.
    - Başlığı kızı Kaia'ya devreder.
    - Varek Meclis Başı olur. Varek önceki zincirde düştüyse bu yol kapanır.

### Başakbükü: muhtarlık, insan, köy
- **Yeni mekân:** Meşe Korusu ve Arılıklar.
- **Kişiler:** 4 aile üyesine 5 sakin eklendi:
  - Hancı Hamlin
  - Ebe Mabel Nine
  - Vergi kâtibi Will
  - Arıcı Nell
  - Çoban Pim
- **Dertler:**
  - Kötü yılda hasat kaygısı (tohumluk, vergi ertelemesi).
  - Goblin sızma kampları ya da aç kurtlar yüzünden ağıl baskını.
  - Değirmen çarkı arızası; kışın daha sık.
  - Sonbaharda Altınova'ya vergi ulağı.
  - Korudaki goblin izleri.
- **Zincirler:**
  - **Ambarın Altındaki Çukur:** Godric kötü hasatta tahılı saklar, Will sessizliğinin fiyatını artırır, bir müfettiş gelir. Sonunda ya Godric kıtlıkta çukuru açıp köyü doyurur ya da görevden alınır ve Tobias muhtar olur.
  - **İkinci Çarkın Bedeli** Altınova'daki zincire bağlıdır. Cedric o sırada düşmüşse Tobias'ın borcu silinir; düşmemişse değirmenin yarısı Cedric'e geçer.
  - **Bahar Kervanı:** Wren kaçmayı planlar. Üç sonuç olabilir:
    - Babasının rızasıyla gider.
    - Gece kaçar.
    - Annesiyle konuşup kalır.

### Söğütçay: ihtiyarlar, insan, köy
- **Yeni mekân:** Doğu Çamlığı ve Yaşlı Çamlar.
- **Kişiler:** 4 aile üyesine 4 sakin eklendi:
  - Hancı ve kayıkçı Rafe
  - Ağ ören Maud
  - Oduncu Edwin
  - Gözcü Lark
- **Dertler:**
  - Bahar taşkını.
  - Balık azlığı.
  - Altınova'nın odunu azalınca tomruk ve direk siparişi.
  - Çamlıktaki goblin izleri.
- **Zincirler:**
  - **Sonbahar Sepetleri:** Hilda eksik sepetleri fark eder, Arlo dedesini gördüğünü Lark'a anlatır, pazarlığı tanımayan yeni bir sürü baskın yapar. Üç sonuç olabilir:
    - Oswin ihtiyarlara itiraf eder ve köyün savunmasını Garrett üstlenir.
    - Oswin goblinlerle gizli yeni bir pazarlık yapar.
    - Oswin ormandan dönmez.
  - **Yaşlı Çamlar** Yeşilkoru ile ortaktır. Caeryth kesilen çamların kütüklerini bulur ve bir elf heyeti gelir. Sonunda ya Garrett yüz fidan dikip barış yapar ya da Konsey Söğütçay oduncularına sınırı kapatır.

## Şehirler arası bağlar

- Maelis ile Annika arasında gizli bir dostluk var.
- Caelen, Bruna ve Kaia birbirine bağlı.
- Varek ile Vaeryn gizli ortak; Faendor ile Skarn da gizli iş yapıyor.
- Will ve Merrick, Cedric'e rapor veriyor.
- Ninne ile Godric arasında un anlaşması var.
- Garrett hem Dorran'la hem Hendrick'le bağlantılı.
- Nell ile Garrett birbirine güveniyor.

Zincirler birbirinin sonucunu okuyabilir:

- Bir kişinin bayrağı olup olmadığına bakmak için `w.flagged(id)` kullanılır.
- Başka bir zincirin nasıl bittiğini öğrenmek için `w.ending(zincirId)` kullanılır.

## Test (8 yıl, başsız koşu)

| Yerleşim | Kişi | Yıllık iş | Aynı anda en çok açık |
|---|---|---|---|
| Altınova | 16 | ~62 | 8 |
| Yeşilkoru | 12 | ~58 | 7 |
| Çamlıyuva | 12 | ~43 | 5 |
| Başakbükü | 9 | ~35 | 5 |
| Söğütçay | 8 | ~28 | 4 |

- 12 zincirden 11'i 2–5 yıl içinde bir sonla bitti. Hazinedarın İkinci Defteri ise bu koşuda başlamadı, çünkü başlaması için Altınova'da karaborsa çıkması gerekiyor. Aynı zincir farklı koşularda farklı sonlara gitti.
- Düğünler ve doğumlar her ırkın kendi temposunda oldu. İnsanlar ve hayvan-soylular evlenip çocuk sahibi oldu. Elf flörtleri ise sürüyor: 8 yılda tek bir elf düğünü olmadı.
- Bir kişinin aynı anda iki eşi olması ve yerleşimden ayrılmış birinin evlenmesi test sırasında görüldü, ikisi de düzeltildi.

## Şifalı ot düzeltmesi

Yeşilkoru'nun şifalı ot stoğu eskiden ilk iki ayda sıfıra düşüp bir daha dolmuyordu. Elfler otun ustası olduğu için başlangıç stoğu (90), deposu (140) ve toplama hızı (yazın 5.6, kışın 3.4 günlük) artırıldı. Çamlıyuva'nın toplama hızı da biraz yükseltildi. Artık stok kışın düşüyor, baharda yeniden doluyor.

## Yaşayan yerleşim katmanı (`src/settlementPolitics.ts`)

Her gün saat 10'da çalışır. Motor yine yerleşim adı bilmez; her şey paketteki yönetim biçimine ve ırka bakar.

### Veraset

Yöneten kişi öldüğünde, kaçtığında, göç ettiğinde ya da başka bir nedenle sahneden çekildiğinde yeri boş kalmaz. Halef yönetim biçimine göre seçilir:

| Yönetim | Halef nasıl seçilir |
|---|---|
| Lordluk (Altınova) | Varis, sonra evlat, sonra eş, sonra ailenin herhangi biri. Aile tükenirse en varlıklı kişi kendi gücüyle konağa yerleşir. |
| Konsey (Yeşilkoru) ve Klan Meclisi (Çamlıyuva) | Ailenin varisi, eşi, büyükleri ve rakibi arasında oylama. Oylamada kişinin halk arasındaki dostlukları sayılır. |
| Muhtarlık (Başakbükü) | Varis ve kötü niyetli olmayan sakinler arasında oylama. |
| İhtiyarlar (Söğütçay) | Yaşı ve saygınlığı en yüksek olan başa geçer. |

- Herkesin bildiği bir suçlama ya da görevden alma bayrağı taşıyan kişi lordlukta sıradan atlanır, oylamalarda da ağır oy kaybeder.
- Yönetim aileden çıkarsa huzursuzluk 8 artar ve olay metni bunu söyler.
- Zincirler de yöneticiyi değiştirebilir (`w.setRuler`). Örnekler: Garron'un Meclis Başlığı'nı Kaia'ya devretmesi, Başakbükü'nde Tobias'ın seçilmesi, Söğütçay'da Garrett'ın ihtiyarların başına geçmesi.
- Kişiler artık kendileri de ölebilir: yaşlılık ya da beklenmedik bir hastalık. Risk ırkın yaşam döngüsüne göre ölçeklenir, 388 yaşındaki bir elf "yaşlılıktan" ölmez.
- Şehir ekranındaki aile bölümü şu an kimin yönettiğini, nasıl başa geçtiğini ve kaç gündür yönettiğini gösterir.

### Gezginler ve haber

`#gezgin` etiketli kişiler (Malek, Perrin, Merrick, Faendor, Joss, Pip, Rafe) ortalama 45 günde bir başka bir yerleşime 6–15 günlük yolculuğa çıkar.
- Giderken kendi yerleşiminin son haberini oradaki birine anlatır, dönerken de oranın haberini getirir. Haber, dinleyenin hafızasına "X Altınova'dan haber getirdi: …" diye girer.
- Gittiği yerde yerlilerle zamanla tanışır, böylece yerleşimler arası dostluklar doğar.
- Şehir ekranında yoldaki kişi "Yolda · Yeşilkoru" diye görünür, misafir olunan şehirde de "Şehirde misafir" satırında çıkar.

### Oyuncunun ünü

Her yerleşimde ayrı bir ün puanı tutulur (-100 ile 100 arası). Etiketler: Kahraman, Sevilen, Tanınan, Yabancı, Şüpheli, İstenmeyen.
- İş tekliflerinin kilidi artık kişinin güveni ile ünün yarısının toplamına bakar. Bir köyde sevilen biri, orada henüz tanımadığı kişilerden de iş alabilir.
- Oyuncu karakteri geldiğinde işler `addReputation` ile ünü değiştirecek. Şimdilik herkes "Yabancı" başlar.

### Büyüme ve göç

Her yerleşim için iyi ve kötü gün sayacı tutulur.
- İyi gün: mutluluk 55 ve üstü, huzursuzluk 25'in altında, yiyecek fiyatları makul ve kriz yok.
- Kötü gün: huzursuzluk 45 ve üstü, yiyecek fiyatı çok yüksek ya da salgın, isyan veya karaborsa krizi var.
- Yaklaşık bir yıl iyi giden yerleşime yeni bir aile gelir. Her yerleşimin iki "yeni gelen" sakini hazırdır (Perrin, Gwen, Sorwen, Thaon, Pip, Torben, Dale, Rosie, Corwin, Ivy); gelene kadar sahnede yokturlar.
- Yaklaşık beş ay kötü giden yerleşimden, ailesi ve yetimi olmayan, en mutsuz sakin göç eder. İnsanlar en mutlu insan yerleşimine, elfler güney kıyılarındaki elf yurtlarına, hayvan kulaklılar kuzey ormanlarındaki klanlara gider.
- 10 yıllık testte yeni gelenler 2.–4. yıllarda geldi. İlk yıl kuraklıkla geldiğinde Çamlıyuva'da isyan ve karaborsa, Yeşilkoru'da salgın çıktı; Saelith ve Nima o kışın sonunda göç etti. Bu bilinçli: kıtlık yılı insanları yerinden eder.

### Gerilim panosu

Şehir ekranının genel görünümünde "Gerilimler · herkesin konuştukları" bölümü var. Orada şunlar görünür:
- yeni yöneticinin kaç gündür başta olduğu;
- herkesin bildiği husumetler (sırlar gösterilmez);
- son olaylar ve göçler.
Bu bölüm oyuncunun bir yerleşime girince "burada neler oluyor" sorusuna tek bakışta cevap verir; ileride AI anlatıcı da aynı listeyi kullanabilir.

## Yabancıya tutum (2026-12-09)

Her yerleşim paketinde `stranger: StrangerPolicy` alanı var (`settlements/types.ts`), mantık `src/strangers.ts` içinde.

**Duruş** = yerleşimdeki ün + kefil katkısı + sürgün cezası. Kefil: partide o yerleşimin bir yerlisi ya da o yerleşimden oyuncuya güveni 40 ve üstü olan biri. Sürgün: `exiles` listesindeki biri partideyse duruş düşer (Lyra, Yeşilkoru'da -15).

Motor üç şeyi uygular:
1. **Kapı**: `gate` olan yerleşime ilk girişte, kapıdan içeri bir mekâna gidilince sorgu yapılır (`gateMinutes`). Duruş `refuseBelow` altındaysa geri çevrilir. Geçerse `economy.strangerStatus[sid]` = `gözetim` ya da `kabul` (kayıtla saklanır).
2. **Mekân kilidi**: `places` içindeki mekânlara duruş yetmeden girilmez (`goToPlace` reddeder, listede "(sana kapalı)" yazar).
3. **Gözetim**: duruş `fullAt`a ulaşana kadar yanında gözcü olur; ulaşınca gözcü ayrılır.

Anlatıcıya giden: içerideyken `YABANCIYA TUTUM / KAPIDASIN / GÖZETİM / SANA HENÜZ KAPALI MEKÂNLAR`, dışarıdayken en yakın iki yerleşim için `YAKINDAKİ YERLEŞİMLERİN YABANCIYA BAKIŞI`. Sistem isteminde kural: kişiler bunlara aykırı vaat vermez, kapı sorgusunun sonucunu motor belirler.

| Yerleşim | Tutum | Kapı | Kilitli mekânlar (duruş) | Gözetim kalkar |
|---|---|---|---|---|
| Yeşilkoru | kapalı | 30 dk korucu sorgusu, gözcü | Koru Mahalleleri 20, Arşiv 30, Meclis Salonu 40 | 35 |
| Altınova | açık | 5 dk, sorgusuz | Lordun Konağı 15 | hemen |
| Çamlıyuva | temkinli | 10 dk, koklama ve soru | Avcılar Locası 20, Klan Konağı 25, Gözcü Kuleleri 30 | 20 |
| Başakbükü | açık (kapısız köy) | yok | Değirmen 10 | 5 |
| Söğütçay | temkinli | 5 dk, köprüde soru | Tomruk Deposu 10 | 10 |

Altınova karışık bir şehirdir: cüceler, elfler, hayvan-soylular, orklar ve kuzeyliler küçük sürtüşmeler dışında rahat yaşar.
