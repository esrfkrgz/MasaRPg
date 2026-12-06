# Görsel Efektler ve Canlı Katmanlar

Bütün efektler mevcut resimlerin üstüne canvas ile çizilir. Yeni resim dosyası yoktur, hepsi simülasyonun durumundan okunur. "Atmosfer Kapalı" düğmesi haritadaki efektleri kapatır.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `src/weatherFx.ts` | Yağmur, fırtına, kar, sis, şimşek, mevsim tonu. Harita ve şehir ortak kullanır. Geçişler yumuşaktır ve gerçek zamana bağlıdır, oyun duraklasa da tamamlanır. |
| `src/cityFx.ts` | Şehir panoraması: baca dumanı, pazardaki halk, isyan kalabalığı, yangın, salgın pusu, şenlik havai fişekleri. |
| `src/mapFx.ts` | Harita: hayvan figürleri, yoldaki gezginler, yerleşim dumanı, harita ölçeğinde yangın, isyan meşaleleri ve şenlik fişekleri. |
| `src/guildRender.ts` | Maceracı partileri artık yürüyen bir grup olarak görünür; kalkan, sancak direğinin ucunda durur. |

## Neye bağlı?

- **Hava:** `state.weather` (açık, yağmur, fırtına, kar). Yağmur ve kar ekranın önünde çizilir, yakınlaştırma ne olursa olsun yoğunluk aynı kalır. Fırtınada ekran aralıklarla şimşekle aydınlanır; şehir görünümünde gökte yıldırım çizgisi de görünür.
- **Sis:** Sabah saatlerinde yoğunlaşır; ilkbahar ve sonbaharda daha çok olur, yağmur ve kardan sonra artar. Yeşilkoru'da ve Çamlıyuva'da ormandan gelen ek bir pus vardır.
- **Mevsim tonu:**
  - İlkbahar taze yeşil, yaz sıcak altın tonundadır.
  - Sonbaharda ormanlar kızıllaşır.
  - Kışın renkler solar ve beyaz bir kırağı örtüsü iner.
  - Mevsim değişince ton birkaç saniyede kayar.
- **Baca dumanı:** Kışın ve sabah-akşam ocak saatlerinde yoğundur, yaz öğlesinde azdır. Rüzgâr havaya göre değişir, fırtınada duman yana yatar. Tabakhanenin dumanı koyudur, Goblin İni'nde büyük ateş dumanı tüter.
- **Halk:**
  - Gündüz pazar meydanında ve hanın önünde dolaşırlar; bir kısmı durup alışveriş eder.
  - Salgında sokaklar boşalır. Yağmurda, karda ve fırtınada da kalabalık seyrelir.
  - Şenlikte kalabalık artar. Gece yalnızca meşaleli bekçiler dolaşır.
  - Her ırkın kendi görünüşü vardır: elfler uzun ve sivri kulaklı, hayvan kulaklılar kulaklı, goblinler küçük ve yeşildir.
- **İsyan:** Meydanda kolunu kaldıran bir kalabalık toplanır. Gece meşaleler yanar, devrilmiş bir araba yanar ve meydan kızıl bir ışığa bürünür.
- **Yangın:** Mahallelerden birinde alevler, kıvılcımlar ve kara duman sütunu görünür. Aynı yangın haritada da duman sütunu olarak seçilir. Alevler krizin ortasında en güçlü haldedir.
- **Şenlik:** Gece gökyüzünde havai fişekler patlar. Elf şenliğinde fişekler yeşil-gümüş, av şenliğinde turuncu olur.
- **Hayvanlar:**
  - Geyik, yaban domuzu, kurt, ayı ve vaşak kendi şekilleriyle çizilir. Geyiklerin önderi boynuzludur, sürüde yavrular da vardır.
  - Otçullar dolaşır ve başlarını eğip otlar.
  - Aç kurt sürüsü sıra halinde, daha hızlı koşar.
  - Çok saldırgan yırtıcıların etrafında kesikli kırmızı bir halka görünür.
- **Gezginler:** `npcTravel` yolculuklarında kişi gidiş ve dönüş yolunu gerçekten yürür. Yol, partilerin kullandığı yol bulma sistemiyle çizilir. Gece fenerinin ışığı görünür.
- **Partiler:**
  - Yürürken iki sıra halinde ilerler.
  - Araştırırken etrafa dağılır.
  - Çatışmada halka kurar ve kılıçları parlar.
  - Gece mola verdiğinde kamp ateşi yakar.
  - Geri çekilirken sancak kırmızıdır.

## Test

`npm run dev` ile açılan sürümde tarayıcı konsolunda `__masa.current` (dünya durumu) ve `__masaTime.current` (oyun dakikası) vardır. Hava, mevsim, kriz ve şenlik elle verilerek efektler denenebilir. Bu kancalar yalnızca geliştirme sürümünde bulunur.

## Sıradaki fikirler

### Vahşi yaşam

- **Av sahnesi:** Kurt sürüsü bir geyik sürüsüne yaklaştığında, `ecologySim`'deki av olayıyla eşzamanlı kısa bir kovalamaca görünür. Geyikler dağılır, kurtlar peşinden koşar.
- **Göç izleri:** Kışın geyik sürüleri vadilere iner. Haritada karda kısa bir süre kalan ayak izleri bırakırlar.
- **Kuşlar:** Sonbaharda güneye uçan V düzeninde kuş sürüleri geçer. Kıyıdaki martı sistemi zaten var, aynı yapı kullanılabilir.
- **Ayı mevsimi:** Kışın ayı figürü görünmez, çünkü kış uykusundadır. İlkbaharda yavrularıyla birlikte geri gelir.
- **Avcı izi:** `hunterPressure` yüksek bölgelerde ara sıra tuzak kuran avcı figürleri görünür.
- **Goblin hayvanları:** Goblin baskınlarında çalınan koyunların kampa sürüldüğü kısa bir sahne gösterilir.

### Parti

- **Çatışma sahnesi:** Partinin karşısında goblin figürleri belirir. Çatışma bitince kazanan taraf kalır, kaybeden kaçar.
- **Yaralılar:** `woundedCount` kadar üye sedyede taşınır ya da topallayarak yürür.
- **Ganimet:** Dönüşte yük atı ya da sırtlarında çuvallar görünür; zor görevden sonra yük artar.
- **Oyuncu partisi:** Oyuncu karakteri geldiğinde onun partisi aynı sistemle çizilir. Üyeler sınıflarına göre görünür (kalkanlı savaşçı, asalı rahip, yaylı izci), gece kamp ateşi başında oturur.
- **Kamp:** Uzun görevlerde haritaya küçük bir çadır ve ateş bırakılır, parti ayrılınca söner.

### Genel

- **Şenlik süsleri:** Gündüz şenlikte meydanda renkli bayrak dizileri ve fener ışıkları görünür.
- **Kervan baskını:** `routeDanger` yüksek yollarda devrilmiş araba ve dağılmış yük gösterilir.
- **Mevsim olayları:** Hasatta tarlalarda çalışan köylüler ve ekin balyaları, kışın donmuş göl yüzeyi.
- **Gece gökyüzü:** Şehir görünümünde açık gecelerde ara sıra kayan yıldız geçer.
