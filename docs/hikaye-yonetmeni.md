# Hikâye Yönetmeni (hesaplanmış görev ve olay motoru)

Esref'in isteğiyle (2026-12-18). Kod: `src/narrator/storyDirector.ts`. Kayıt sürümü 6 (eski kayıtlar kendiliğinden geçer).

## Ne yapar

Her oyun günü **saat 12:00'de** dünyayı okur ve bir **dramatik baskı** hesaplar. Baskı eşiği aşmadıkça yeni hikâye çıkmaz;
bu yüzden her gün görev gelmez. Sakin dönemler olur, kriz zamanlarında olaylar sıklaşır.

Baskıyı artıranlar: krizler (salgın, yangın, isyan, karaborsa), baskın aşamasındaki goblin kampları, yüksek huzursuzluk,
oyuncunun ünü, **oyuncunun düşmanları ve dostları**, zamanı gelmiş hikâye bağları.
Baskıyı azaltanlar: oyuncunun elindeki süren hikâyeler ve serüvenler. Bir hikâye bitince dünya birkaç gün "nefes alır"
(sakin dönem; uzun hikâyeden sonra daha uzun).

Eşik 70 (bir hikâye sürüyorsa 100). Aynı anda en çok 2 hikâye. 10 yıllık bot testinde yılda ~24 hikâye başladı:
ortalama 15 günde bir. Yaklaşık %20'si oyuncu oralara hiç uğramadığı için oyuncuya ulaşmadan söndü.

## Rastgele değil, hesaplanmış

- Her şablon dünyanın gerçek hâline bakar ve bir **uygunluk puanı** verir. En yüksek puanlı, yakın zamanda kullanılmamış şablon seçilir.
- Kişiler gerçek kayıtlardan gelir: aralarında gerçekten husumet olan sakinler, bir sakinin gerçek akrabası, gerçek lonca üyesi,
  gerçek goblin kampı. Gerekirse yerleşimin isim havuzundan (Türkçe olmayan adlarla) yeni kişi yaratılır.
- Aynı gün + aynı dünya = aynı karar (zar yerine karma, "hash"). Aynı kişi 60 gün dinlenir, aynı ikilinin husumeti bir yıl tekrar açılmaz.
- Oyuncuya uzak yerleşimlerde (90 km'den uzak) giriş sahnesi gerektiren hikâye kurulmaz.

## Hikâyenin yapısı

Her hikâye adımlardan oluşur: **Giriş, Gelişme, Doruk, Sonuç**. İki tür adım vardır:

- **Sahne:** oyuncu doğru yerdeyken (yerleşimde, yolda ya da her yerde) anlatıcıya düşen olay. Önceden yazılmış replikler,
  bazen motorun attığı bir zar (ör. sorguda kendini savunmak) ve etkileri vardır.
- **Görev:** mevcut serüven motoru üzerinden yürür (`seruven` kabul / yol / sorgula / karar). Beceri yolları, süre,
  bazen dövüş, bazen yalan (sorgulayınca gerçek ortaya çıkar) ve sonunda karar seçenekleri.

Her adımın dalları önceden planlıdır: başarı, başarısızlık, her karar seçeneği ve **ihmal** (oyuncu üstlenmezse dünya onsuz ilerler).
Anlatıcı brief'inde yalnızca oyuncunun yaşadığı hikâyeler görünür; "GİZLİ YÖN" satırı hikâyenin nereye gidebileceğini
anlatıcıya söyler ama oyuncuya açık etmemesini ister.

## Şablonlar

| Şablon | Tetikleyen | Uzunluk | Sonuçlar |
|---|---|---|---|
| Eski Husumet | İki sakin arasında gerçek düşmanlık (ilişki ≤ -35) | uzun | barış, bir tarafı tutmak (düşman doğar), ihmal: kavga ve huzursuzluk. Haksız olan bazen şikâyet edendir (yalan). |
| Kayıp Yakın | Goblin kampı baskı aşamasında + yakında akrabası olan bir sakin | uzun | kurtarma: kurtarılan yeni yoldaş adayı olur; geç kalınırsa yas, sonra öfke dalı (vazgeçir / birlikte kampa / yalnız gider yaralanır) |
| Adının Lekesi | Oyuncu hakkında taze iyi bir söylenti (kıskançlık) | orta | sorgu sahnesi (zar), söylentinin kaynağı, yüzleşme: ifşa (düşman, sonra hesaplaşma), affet (dost), korkut |
| Loncadan Bir Rica | Oyuncu loncaya kayıtlı + yaralı ya da borçlu bir lonca üyesi | orta | borcu öde, ihbar et (tefeci düşman olur), korkut, ihmal |
| Yolcu Ruhunun Armağanı | Kese boş, yaralı ya da yoldasın | kısa | ateş başında yemek ve armağan; günler sonra küçük bir rica, yapılırsa yeni yoldaş |
| Ambarın Sırrı | Huzursuzluk, kriz ya da pahalı tahıl (Yeşilkoru hariç) | uzun | halka aç, yönetime götür, rüşveti al (şikâyetçi seni lekelemeye başlar) |
| Kökün Sınavı | Yeşilkoru yakınında, elf güveni orta | uzun | kaçak oduncuyu elflere teslim et, kaçır (yeni yoldaş), birlikte iş iste |
| Hesaplaşma | Yalnızca bağla: eski bir düşman | orta | pusu, bağışla (dosta dönebilir), zindana teslim, öldür |
| Eski Bir Dostun Haberi | Yalnızca bağla: eski bir dost | kısa | hediye ve rica; yapılırsa yoldaş adayı |

### +18 mod şablonları (2026-12-18)

Yalnızca oyunun mevcut **+18 modu** açıkken (varsayılan kapalı; `adultMode.ts`) seçilirler. Mod kapalıyken hiçbiri çıkmaz,
bekleyen yetişkin bağları da sessizce düşer. Mod açıkken bu şablonlar küçük bir öncelik alır ve Gemma bu yayların repliklerini
daha çiğ, tensel ve sert bir tonda cilalar. Bütün kişiler yetişkindir; bekçi yetişkin yaylarda çocuk anılmasını reddeder.
Cinsel yakınlık hiçbir zaman şablonla dayatılmaz; motorun rıza kuralları (party.ts) geçerlidir.

| Şablon | Tetikleyen | Sonuçlar |
|---|---|---|
| Yatakta Hançer | Yerleşimde ve kesen doluyken (düşmanın varsa onun adamı) | handaki çekici yabancı bir casus: kurtar (yoldaş adayı), ihbar et, yalan haber yolla; fark etmezsen soyulursun |
| Kan Bedeli | Yalnızca bağla: bir düşmanı öldürdüysen (Hesaplaşma'da "bitir") | kardeşi kan ister: kan parası, onu da öldür, sakat bırak; kaybedersen ağır yara ve dava sürer |
| Kara Öz | Karaborsa ya da suç dalgası, keyfi kaçmış bir sakin (Yeşilkoru hariç) | yasak öz bağımlılığı: mahzeni yak, satıcıya ortak ol, bağımlıyı şifacıya taşı; ihmal edilirse bağımlı ölür |
| Yasak Aşk | Evliliğinde mutsuz bir sakin | gizli sevgiliye mektup: kaçmalarına yardım, eşe söyle, ikisine şantaj |

10 yıllık bot (+18 mod 5. yıldan sonra açık): yeni hata yok, yetişkin şablonlar 18–20 kez çıktı; mod kapalı koşuda hiç çıkmadı.

**Hikâyeler birbirine bağlanır:** sonuçlar `link` etkisiyle ileriye bir bağ bırakır. İfşa edilen kıskanç ya da ihbar edilen
tefeci 25–30 gün sonra "Hesaplaşma"yı başlatır; rüşvet alırsan şikâyetçi "Adının Lekesi"ni başlatır. Dost olanlar (tavrı 45 ve üstü)
"Eski Bir Dostun Haberi"ni, düşmanlar (-50 ve altı) "Hesaplaşma"yı doğurabilir.

## Sonuçların etkisi

Ün, para, fraksiyon, yerleşim huzursuzluğu ve stokları, söylenti, kişilerin oyuncuya tavrı (hikâye kişi kaydı), sakinlerin güveni ve
keyfi, sakinler arası ilişki, yeni yoldaş adayı (yeni kişi hanında bekler; sakin ise davete açılır), yeni düşman, ölüm (sakinin aile kaydına da işler),
zindan, yara, goblin kampının erimesi.

## Kural bekçisi

Hikâye kurulmadan önce bütün metinler doldurulup denetlenir: barut, tüfek, ejderha, büyücü gibi dünya dışı şeyler, Türkçe kişi adları,
doldurulmamış yer tutucular. Bekçiden geçmeyen hikâye kurulmaz (günlüğe yazılır).

## Yerel YZ'nin katkısı

Yapıyı motor kurar; YZ yalnızca **üslup** verir. Bir sahne beklerken oyun, Ollama'daki anlatıcı modeline o sahnenin repliklerini
konuşanın yaşına, işine ve ırkına göre yeniden yazdırır (anlam, adlar ve olgular aynı kalır; goblinler bozuk konuşur).
Sonuç bekçiden geçmezse, sayısı tutmazsa ya da Ollama kapalıysa atılır ve motorun yazdığı replik kullanılır. Kapatmak için
tarayıcıda `localStorage.setItem('masarpg.hikayeYZ','0')`.

## Kod bağlantıları

- `progressStep.ts`: saat başı `stepStory`, brief'e `describeStory`.
- `questEngine.ts`: yeni serüven türü `hikaye`, kapanış kancası `onSagaClose`, hikâye adımları 3 serüven sınırına sayılmaz,
  kararla birlikte anında kapanır (geri dönüp teslim etmek gerekmez), adımın kendi düşmanı (`data.foe`).
- `party.ts`: `addStoryCandidate` (motorun yarattığı kişi yoldaş adayı olur).
- `save.ts`: sürüm 6, durum `character.prog.story` içinde.
- `App.tsx`: saat başı YZ cilası (`polishStoryLines`).

## Test

`tsc` temiz. 10 yıllık bot (hikâye adımlarını kabul eden, emek veren, kararları sırayla seçen ve her beş ricadan birini
kasten görmezden gelen): yeni hata yok, 240 hikâye, 9 şablonun 8'i ve neredeyse bütün dallar çalıştı (Kökün Sınavı'na bot
Yeşilkoru'ya az uğradığı için düşmedi), kayıt sürüm 5 → 6 geçişi sorunsuz.
