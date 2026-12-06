# Kişilerin Dertleri, Hedefleri ve Görevleri

Kod: `src/npcLife.ts`. Kişiler `src/residents.ts` (sakinler) ve `src/leaderFamilies.ts` (lider aileler) dosyalarından gelir. Şimdilik dert kataloğu yalnızca Altınova için yazıldı.

## Döngü

Her gün saat 08:00'de şu döngü işler:

1. **Durum.** Her kişinin bir kesesi, ruh hali, sağlığı ve hedef ilerlemesi (0–100) vardır. Oyuncuya güveni de tutulur; oyuncu karakteri gelince kullanılacak. Her kişinin bir kez üretilen yakınları vardır: eş, çocuk, anne/baba, kardeş, çırak. Ölen yakınlar ölü olarak kalır.
2. **Dertler** üç kaynaktan doğar:
   - **Dünya:** ekmek fiyatı, salgın, yakındaki goblin kampları, odun ve demir stoğu, isyan, hırsızlık dalgası, sonbahar. Koşul ortadan kalkınca dert ve görev kendiliğinden geri çekilir.
   - **Hayat:** hasta yakın, borç, kayıp yadigâr, gizli mektup, komşu kavgası, kayıp çırak, alacak. Kışın hastalık daha sıktır. Kavgacı mizaçlılar daha çok kavgaya karışır, yoksullar daha çok borca girer.
   - **Hedef:** Her kişinin kendi hedefine hizmet eden görevleri vardır. Örneğin Roland Goblin İni'ni keşfettirmek, Brom alt galeriden cevher getirtmek, Cedric sahte goblin izleri bıraktırmak ister.
3. **Önce kendileri çözer.** Çözme şansı keseye ve mizaca göre değişir: kurnaz ve zengin olanlar daha kolay, saf ve korkak olanlar daha zor çözer.
4. **Çözemezlerse iş teklifi açılır.**
   - Teklif şablondan doldurulur: yakının adı, kayıp eşya, borçlunun adı ve benzeri.
   - Zengin kişi daha çok öder.
   - Bir kişinin en fazla 2, bir yerleşimin en fazla 14 açık işi olur.
   - Aynı iş 150 gün içinde tekrar verilmemeye çalışılır.
   - İyi kişiler karanlık iş vermez.
   - Bazı işler için kişinin oyuncuya güvenmesi gerekir (`minTrust`). Güven yetmezse ekranda yalnızca "söylenmemiş bir iş" görünür.
5. **Süresi dolarsa dünya kendi yürür.** Ruh hali, kese, sağlık ve hedef etkilenir. Bazı sonuçlar şansa bağlıdır: hasta yakın %30 ihtimalle ölür, kayıp çırak %40 ihtimalle bulunamaz. Ağır sonuçlar "Halk" olayı olarak kronolojiye düşer.
6. **Hedefe ulaşmak.** Kişi hedefine ulaşınca bir kez dünyaya duyurulur. Örneğin Silas Tüccar Loncası'nın başına geçer, Liora konaktan kaçar, Dorran madenci ücretlerini artırtır.

## 5 yıllık test (Altınova, 16 kişi)

- 361 iş teklifi çıktı, yani yılda yaklaşık 72; kişi başına yılda 4–5 iş.
- 38 farklı iş vardı ve 11 türe dağıldı.
- Krizli yıllarda dünya kaynaklı işler kendiliğinden çıktı: "Köyden un getir", "Aşevine bağış topla", "Fırıncıyı sustur", "Gece taşıması".
- Kişiler yakınlarını kaybetti, çıraklar kayboldu, galeride tavan çöktü. 5 yılda 24 "Halk" olayı kronolojiye düştü.

## Ekranda

Altınova ekranında şunlar görünür:

- **Genel sekmesi:** "İş Teklifleri" (bütün açık işler) ve "Tanınan Yüzler" (kişiler ve ruh halleri).
- **Mekân sekmeleri:** O mekândaki işlerin tam metni, ödülü, kalan gün sayısı ve nerede verildiği (lonca panosu ya da yüz yüze). Karanlık işler kırmızı çerçeveyle gösterilir.

## C: İlişkiler, hayat olayları ve hafıza (`src/npcSocial.ts`)

- **İlişki puanı:** Her kişi çifti için -100 ile 100 arasında bir puan tutulur.
  - Başlangıç değerleri lider aile bağlarından ve elle ayarlanmış sakin çiftlerinden gelir.
  - Gizli ilişkiler ekranda gösterilmez; Silas ile Cedric'in ortaklığı bunlardan biridir.
- **İlişkiyi değiştirenler:**
  - Aynı mekânda çalışanlar zamanla tanışır.
  - Dertli birine en yakın dostu yardım eder. Kendi çözme şansı 1,6 katına çıkar ve dostluk artar.
  - Kavga artık gerçek bir kişiyle olabilir. Çözülmezse aralarındaki puan düşer, iş bazen divana gider. Lider aile üyeleriyle ancak gerçek bir husumet varsa kavga çıkar.
  - Alacak, gerçek ve kesesi dar bir kişiden tahsil edilebilir.
- **Flört, nişan, düğün:**
  - Gizli mektup bekâr gerçek bir kişiye gidebilir. Arası iyi iki bekâr arasında yakınlık kendiliğinden de başlayabilir.
  - Mektuplar ve buluşmalar nişana, nişan 35–65 gün sonra düğüne varır. Eşler birbirinin yakınlarına eklenir.
  - Aynı lider aileden kişiler (kardeşler, ebeveyn ve çocuk) birbiriyle evlenmez.
- **Doğum:** Evli ve yaşı uygun kişilerde yılda yaklaşık %11 ihtimalle olur. İki doğum arasında en az 400 gün geçer.
- **Yaşlılık:** Yaşlı anne ve babalar zamanla ölebilir.
- **Hafıza:** Her kişi en fazla 16 anı tutar. Her anının bir önemi (1–3) vardır ve herkesin bilip bilmediği işaretlenir. Önemi 3 olan, hayatı değiştiren anılar unutulmaz.
- **Ekranda kişi kartı:** Yakınları (ölenlerin üstü çizili), yakın dostları, arası bozuk olduğu kişiler ve herkesin bildiği son önemli olaylar görünür. Kişinin kalıcı bir durumu varsa ruh halinin yerinde o yazar, örneğin "görevden alındı" ya da "ortadan kayboldu".

## D: Sırlardan hikâye zincirleri (`src/storyChains.ts`)

Her zincir, kişilerin sırlarından yazılmış bir dizi aşamadır.

- **İlerleme:** Aşamalar oyuncu olmasa da kişilerin kendi çabasıyla ilerler. Aşamalar arasında en az 90 gün geçer.
- **Oyuncuya iş:** Her aşamada zinciri hızlandıracak bir iş açılır. Bu işlerin çoğu için kişinin oyuncuya güvenmesi gerekir.
- **Sonuç:** Son aşama, ilişki puanlarına ve şansa göre dallanır.

**Altınova'nın üç zinciri:**

1. **Hazinedarın İkinci Defteri**
   - **Aşamalar:** Tibb gece taşımasını görür → Hendrick rüşveti görür → Selene kasadaki eksiği kesinleştirir → Liora ikinci defteri bulur → yüzleşme.
   - **Sonuç A:** Cedric görevden alınır, Silas ağır ceza öder.
   - **Sonuç B:** Selene görevden alınır, Tibb ortadan kaybolur.
2. **Alt Galerideki Kapı**
   - **Aşamalar:** Galeriden sesler gelir → Brom kızıl taşın demir cevheri olduğunu anlar → Malek damarı öğrenir → kapı açılır.
   - **Sonuç A:** Malek'in adamları kapıyı kırar, bir madenci ölür.
   - **Sonuç B:** Kapı muhafızlarla açılır; ardından eski tüneller ve kemikler çıkar. Bu, ileride bir zindan için kanca olabilir.
3. **Eski Bir Hesap**
   - **Aşamalar:** Haldor, Malek'i tanır → Haldor anlatır, Roland öğrenir → Roland senetlerin izini sürer → Lord, Malek'le yüzleşir.
   - **Sonuç A:** Malek borcun bir kısmını siler.
   - **Sonuç B:** Malek borcu tahsile girişir; kapı vergisi artar, huzursuzluk yükselir.

Anlatıcı için `getChainSummaries(state, 'altinova')` zincirlerin hangi aşamada olduğunu ve geçmişini verir.

## 6 yıllık test (C + D)

- Üç zincirin üçü de 2–6 yıl içinde kendi sonuna vardı. Bir oyunda Cedric ifşa oldu, başka bir oyunda Selene görevden alındı ve Tibb kayboldu.
- Düğünler oldu: Leydi Liora ile Ozan Corin, Selene ile Yüzbaşı Roland. Doğumlar, divana taşınan kavgalar ve kaybedilen yakınlar da oldu.

## Ana kişilerin çocukları (`src/notables.ts`)
- `npcSocial` bir doğum ürettiğinde anne ya da babadan biri lider aile üyesi veya kartlı sakinse
  çocuk **kartlı kişi** olur (`nk-1`, `nk-2` …): ebeveyn soyadı, doğum anı, çocukluk huyu, ırk.
  Ailenin yakınlar listesinde bebeğin `npcId`'si bu kimliktir. Kartsız yakınların çocukları eskisi gibi.
- Irk hızıyla büyür: insan 16, hayvan-soylu ~14, elf ~112 yaşında yetişkin olur.
- Yetişkinlikte: iki yeni özellik (ebeveynlerden ve rastgele), meslek (yarı yarıya aile mesleği;
  "…başı" gibi unvanlar miras kalmaz), hedef, dert etiketleri (`#aile`, `#kavgacı`, `#sevdalı`,
  `#dar-gelir`, `#usta`). `npcLife` onu tam bir sakin gibi yaşatır (dertler, iş teklifleri, flörtler).
- Cesur/hırslı gençlerin bir kısmı (≈%10–25) **maceracı olmayı** seçer: lonca bir parti kadrosunda
  yer açınca ilk o alınır (`takeNotableRecruit`). Loncada ölürse ailesi yas tutar; emekli olur ya da
  ayrılırsa memleketine "Eski maceracı" olarak döner.
- Şehir görünümünde **Yeni Kuşak** bölümü: portre yuvası (siluet + Yükle), yaş, ebeveynler,
  doğum günü, huy, meslek ve hedef. Çocuklara portre üretilmez.
- 10 yıllık testte 9–17 kartlı çocuk doğdu; doğal akışta 10 yılda yetişkin olan çıkmaz (insan 16 yıl).
  Yaşları elle 20'ye çekilen testte üçü de yetişkin oldu: biri marangoz çırağı, biri aile işinde,
  biri loncaya yazılıp bir partiye katıldı.

## Sıradaki adımlar

- **Oyuncu karakteri gelince:** İşi kabul etme ve tamamlama eklenir; güven ve ün güncellenir, zincir işleri aşamayı hemen ilerletir.
- Diğer yerleşimler yazıldı ve sistem bütün yerleşimlerin ortak mekaniği oldu: bkz. [yerleske-mekanigi.md](yerleske-mekanigi.md).
