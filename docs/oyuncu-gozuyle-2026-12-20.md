# MasaRPg: ilk kez oynayan birinin gözüyle (2026-12-20)

Bu değerlendirme bir yabancının oyuna ilk kez girdiğinde yaşayacaklarını tarif ediyor. Kodda değişiklik yapılmadı.

**Neye dayanıyor:**
- Açılış ekranının ve ilk oyun ekranının gerçek ekran görüntüleri.
- 6 yıllık bot oyununun anlatıcıya giden ilk ve son durum metni (brief).
- Hikâye yönetmeninin 6 yılda ürettiği 300'e yakın sahne (story_log).

**Eksik kalan:** Gemma'nın gerçek anlatımı burada yok, çünkü bu ortamda Ollama çalışmıyor. Bot testinde replik cilalaması kapalıydı. Gerçek oyunda Gemma tekrarların bir kısmını yumuşatır, ama girdi ne kadar tekdüzeyse çıktı da o kadar tekdüze olur.

---

## 1. İlk 5 dakika

**İyi olanlar**
- Açılış ekranı sade ve davetkâr. "Bu dünyadan değilsin…" cümlesi isekai havasını tek satırda veriyor.
- Hazır fantastik isimler, geçmiş seçimi ve her yeteneğin yanındaki "ne işe yarar" açıklaması yeni oyuncuyu yormuyor.
- "Ormanda uyan" düğmesi güzel bir son vuruş.

**Takılan yerler**
- **İlk ekran neredeyse tamamen karanlık.** Haritanın %90'ı sis. Ortada küçük bir orman dairesi ve "Kaelen Ashford" etiketi var, gerisi boş. Hissettirmek istenen yalnızlıkla uyumlu, ama ilk kez gelen biri "oyun yüklenmedi mi?" diye düşünebilir. Daire etrafında hafif bir vinyet ya da tek satırlık bir ipucu yeterli olur. Örneğin: "Haritaya tıklayarak yürü ya da anlatıcıya ne yaptığını yaz".
- **Dünya Olayları panelinde iki çelişki var.**
  - Üst çubuk "312 Y.S." diyor, panel "0. Yıl · 1. Gün" diyor.
  - "Ormanda uyandın" olayı "Şehir" etiketiyle görünüyor.
  - Lore'u özenle kurmuş bir oyunda bu iki küçük çelişki göze batıyor.
- **İlk anda fazla sistem dili var.**
  - "HAREKET · Gizli mod · Arkanda taze iz yok", "Beceriler 0/48" ve "240%" yakınlaştırma göstergesi daha hikâye başlamadan görünüyor.
  - Yeni oyuncu için bunlar gürültü. Gizli mod ve iz paneli ilk izden ya da ilk tehlikeden sonra açılabilir. "0/48" toplam sınırı da oyuncuya oyunun bir tavanı olduğunu hatırlatıyor.
- **Okunabilirlik zayıf.**
  - Sağ paneldeki yazılar küçük ve gri, koyu zemin üstünde düşük kontrastlı. Özellikle "Anlatıcı yalnızca karakterinin gördüğünü bilir…" açıklaması ve Dünya Olayları metinleri.
  - Anlatım okunarak oynanan bir oyunda ana metin en az 15–16 px ve daha açık renk olmalı.
- **Anlatıcı bağlantısı küçük bir kırmızı nokta.** Ollama kapalıysa oyuncu neden bir şey olmadığını anlamaz. Nokta kırmızıyken tek satırlık bir uyarı gerekli: "Anlatıcıya ulaşılamıyor (Ollama açık mı?)".

## 2. Hikâye nasıl hissettiriyor

**İyi olanlar**
- Dünyanın tutarlı bir geçmişi var. Büyük Yangın, elf-insan güvensizliği, Ocak ruhu ve Yolcu inancı, büyünün neredeyse olmaması "gerçekçi bir isekai" tonunu taşıyor.
- "Yerlilerin bildiği" satırları şehirleri kartpostal gibi değil, yaşanmış yerler gibi hissettiriyor.
- Kararların sonucu var. Tefeciyi ihbar edince Hanna düşman oluyor, 60 gün sonra "Hesabımız kapanmadı" notu geliyor. Oyuncuya "dünya beni hatırlıyor" duygusunu veren en güçlü an bu.
- Yoldaşların derin geçmişleri var. Torvin'in Kara Pençe hikâyesi gerçekten iyi bir kişisel görev çekirdeği.

**Takılan yerler (önem sırasıyla)**

1. **Aynı sahne aynı sözlerle tekrar ediyor.** Bu, uzun oyunda büyüyü en çok bozan şey. 6 yılda en çok tekrarlanan replikler:
   - "Otur yolcu. Yolcu ruhu bu akşam ikimizi buluşturdu…": 18 kez, farklı kişilerin ağzından.
   - "Adını duyduk yabancı. Ama dün gece ambarın orada…": 12 kez.
   - "Bunu loncada herkes duymayacak ama ben unutmayacağım…": 10 kez.
   - "Loncadan Bir Rica" 49 kez, "Yolcu Ruhunun Armağanı" 36 kez geldi.

   Bir insan oyuncu ikinci yılda "yine mi aynı tefeci hikâyesi" der. Bugün yalnızca husumet şablonunun varyantları var. Diğer şablonlar da 3–4 varyant ister. Ayrıca aynı şablon aynı oyuncuya en fazla 2–3 kez gelmeli, ya da her seferinde bir öncekine değinmeli. Örneğin: "Yine bir lonca üyesi borç içinde… bu şehirde tefeciler azdı."

2. **"Eski Bir Dostun Haberi" boş replik üretiyor.** Bu bir hata. 17 sahnede `Gerrit Ashford: ""` geçiyor, yani şablonun replik satırı doldurulmuyor. Anlatıcı bunu ya atlar ya da kendisi uydurur.

3. **İsimler çakışıyor.**
   - En sık gelen lonca dostu Gerrit **Ashford**, oyuncunun adı ise Kaelen **Ashford**. Akrabalık ima ediyor ama hiç açıklanmıyor.
   - Aynı kişi (Gerrit) "Loncadan Bir Rica" ve "Eski Bir Dostun Haberi" sahnelerinde art arda dönüp duruyor. Oyuncunun soyadı NPC isim havuzundan çıkarılmalı.

4. **Sahnelerde mantık boşlukları var.**
   - "Yolcu Ruhunun Armağanı" girişinde ateş başında çorba ikram ediliyor. Sonuç ise "Emanet yerine ulaşmadı" diyor, oysa girişte hiç emanet verilmedi. Oyuncu bu emanetin ne olduğunu sorar.
   - Aynı girişte "Otlar üzerine işe yarar birkaç şey öğrendin" ödülü, oyuncu daha hiçbir şey yapmadan veriliyor.
   - "Kayıp Yakın" sahnesinde "Meclis Başı Garron yolda gözü yaşlı" deniyor. Bir şehrin yöneticisi yolda ağlayarak yabancıdan yardım dilemez. Yöneticiler için bir haberci, resmî bir rica ya da gizli bir görüşme olmalı.
   - "(Kaia için "kocası")" kalıbı makine çıktısı gibi okunuyor. Doğrusu "kocası Lukka".
   - Replik içindeki iç tırnaklar ("goblin işi") cümleyi bölüyor. İç alıntı için ‘…’ kullanılmalı.

5. **"Oyuncu bir şey demedi; olaylar kendi akışında sürdü" satırı.** Bu 12 kez tetiklendi. Gerçek oyunda oyuncu sorguyu fark etmeden 2 saat başka işle uğraşırsa, sorgudan zar atılmış olarak çıkıyor. Bu "haksızlık" hissi verebilir. Süreyi oyuncunun bir sonraki eylemine bağlamak daha adil olur: "Sorguda susmayı seçtin" diye kayıt düşülür.

6. **Hikâyeler sık geliyor.** Yılda ~24 hikâye, yani 15 günde bir kez. Bunun üstüne lonca, saga ve NPC görevleri de geliyor. Oyuncu her hana girişte birinin "yanına oturup alçak sesle" dert anlattığı bir dünyada yaşıyor. Yaşayan dünya hissi için sessiz günler de değerli.

## 3. Konuşmalar doğal mı

**İyi olanlar**
- Kişi kartları (konuşma üslubu, mizaç, ruh hâli, istediği şey, "oyuncuya doğrudan söyleme" notları) anlatıcıya gerçek insan oynatmak için çok iyi malzeme veriyor.
- "Değerleri sayıyla söyleme, davranışla göster" kuralı doğru.

**Takılan yerler**
- **Herkes oyuncuyu aynı şekilde seviyor.**
  - Son durumda üç yoldaşın üçü de "seni çok seviyor · yakın dost".
  - Üçünün de en önemli anısı aynı: "(12 kez, en son 5 gün önce) sözünü tuttuğunu gördü".
  - Yoldaşlar arası ilişkilerin hepsi "çok iyi anlaşıyorlar".
  - Gerçek bir grupta biri kıskanır, biri bıkar, biri bir kararına itiraz eder. Zamanla her şey en üst değere doyuyor ve karakterler birbirine benziyor.
  - Öneri: güven artışını belli bir seviyeden sonra yavaşlatmak. Her yoldaşın değerlerine göre farklı olayları "en önemli anı" olarak seçmek. Yoldaşlar arasında küçük gerginlikleri canlı tutmak.
- **Aynı olay 12 kez tek anı olarak sayılıyor.** "12 kez sözünü tuttu" anlatıcı için bilgi, ama oyuncuya bir kişinin onu nasıl hatırladığını anlatmıyor. En çarpıcı tek olayın somut adı daha insanca olur: "Kervandaki çocuğu bırakmadığını gördü".
- **"Herkesin bildiği" satırı kırık okunuyor.** Örnek: "'İş Bitirici' denen Kaelen Ashford derdine çare oldu: Kervancının kim olduğu." Anlam karışık. Dert cümlesi isim hâline getirilmeli: "kervancının kim olduğunu bulmak".
- **Şehir söylentileri hep aynı tondan.** "…mış; …mış" kalıbı doğal. Ama çoğu Çamlıyuva'dan ve hepsi kriz haberi. Arada gündelik dedikodu da gerekli: düğün, kavga, yeni gelen bir tüccar, hava. Yoksa dünya hep kötü haber yayan bir radyo gibi geliyor.
- **Satış listesi fazla teknik.** "SATABİLECEKLERİN: … kısa kılıç → 2 altın 4 gümüş" anlatıcının bilmesi gereken bir şey. Ama Gemma bunu hancının ağzından aynı listeyle okursa sahne bozulur. "Fiyat listesini sayma, sorulursa söyle" kuralı eklenebilir.

## 4. Diğer açılar

- **Ekonomi ve ilerleme hissi.** 6. yılda A sınıfı, 79 ilan bitirilmiş, şehir "herkes seni biliyor" diyor. Güzel bir zirve, ama sonrası için yeni bir hedef görünmüyor. Toprak, unvan, kendi hanını açmak, bir şehrin siyasetine girmek gibi uzun vadeli amaçlar ancak sahnelere dağılmış durumda. Oyuncuya açıkça gösterilmeleri gerek.
- **Karanlık içerik kendiliğinden geliyor.** "Zincir Avlusu" (köle pazarı) gibi ağır mekânlar dünyanın gerçekçiliğine katkı veriyor. Ama ilk kez gelen biri bunu mekân listesinde tek satır olarak görüyor. Bir giriş cümlesi ya da yerlilerin bu yere tavrı eklenirse bağlam kazanır.
- **Sağ panel çok kalabalık.** Hareket, Beceriler, Anlatıcı, Dünya Olayları alt alta duruyor. Dünya Olayları ekranın en altında, kaydırmadan zor okunuyor. Anlatıcı her zaman ana sahne olmalı. Diğerleri sekme ya da katlanır başlık olabilir.

## 5. Önerilen sıra (kısa)

1. Boş replik hatası ("Eski Bir Dostun Haberi").
2. "0. Yıl" ve "Şehir" etiketi çelişkileri.
3. Oyuncu soyadının NPC isimlerinden çıkarılması.
4. Lonca Ricası, Yolcu Ruhu ve Adının Lekesi için 3–4 replik varyantı. Bir şablonun aynı oyuncuya kaç kez gelebileceğine sınır.
5. Yolcu Ruhu'ndaki emanet mantığı. Yöneticilerin "yolda ağlaması". "X için "kocası"" kalıbı.
6. Sorgu zamanlayıcısının oyuncunun bir sonraki eylemine bağlanması.
7. Yoldaş güveninin doyması ve yoldaşların birbirine benzemesi.
8. Okunabilirlik: yazı boyu ve kontrast. İlk ekrana ipucu satırı. Anlatıcı bağlantı uyarısı.
9. Hikâye sıklığını yılda 12–15'e indirme. Söylentilere gündelik dedikodu ekleme.

**Genel izlenim:** Dünya sağlam, lore'u tutarlı. Kararların sonuçları gerçekten geri dönüyor, bu da oyunun en güçlü yanı. Bir insanı kaybettirecek şeyler büyük sistemler değil. Tekrar eden cümleler, herkesin oyuncuyu aynı şekilde sevmesi ve ilk ekranın karanlık, sessiz açılışı. Bunlar düzeltildiğinde oyun "yaşayan bir dünya" hissini çok daha iyi taşır.
