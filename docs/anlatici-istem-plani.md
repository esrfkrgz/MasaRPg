# Anlatıcı istemini küçültme planı (öneri, kod değişmedi)

Dayanak: `docs/ornek-anlatici-girdisi.md` (gerçek oturum, 42.267 karakter, yaklaşık 12.000 token).
Karakter sayıları ölçüldü. Token sayıları kaba tahmin (karakter / 3,5).

## Kısa sonuç

| Parça | Şimdi | Plan sonrası | Nasıl |
|---|---|---|---|
| Sistem istemi | 21.557 | ~11.500 | Eylem kuralları Qwen'e geçer (~8.500), tekrarlar kısalır (~2.500) |
| +18 istemi (açıksa) | 2.241 | ~1.200 | Kısaltma |
| Sohbet geçmişi | 13.637 | ~6.500 | Geçmişte yalnızca anlatı metni kalır, özetleme 24 yerine 16 mesajda başlar |
| DURUM + girdi | 3.087 | ~2.500 | Dünya bilgisi (932) kısalıp sabit isteme taşınır |
| Tekrar önleme notu, özet | 1.745 | ~1.500 | Aynı kalır |
| **Toplam** | **42.267 (~12.000 tok)** | **~23.000 (~6.600 tok)** | Yaklaşık yarıya iner |

En büyük kazanç Qwen'den değil, iki basit değişiklikten geliyor. Birincisi geçmişin kırpılması, ikincisi tekrarlanan kuralların birleştirilmesi. Qwen'in asıl faydası, Gemma'nın her turda 40'tan fazla eylem biçimini aklında tutmak zorunda kalmaması. Bu da kaliteyi en çok etkileyen şey.

## Yeni akış

1. Oyuncu yazar. **Qwen3-1.7B** metni okur, kısa bir bağlamla (son anlatım, seçenekler, sahnedeki kişi ve mekânların kimlikleri, envanter, açık işler) tek bir JSON döndürür: `{"eylem": {...} | null, "zarGerekli": true|false, "belirsiz": true|false}`.
2. Motor eylemi **hemen** uygular ve sonucu MOTOR NOTLARI'na yazar.
3. Gemma notlarla birlikte tek seferde sonucu anlatır.

Yan kazanç olarak bugünkü "Gemma girişimi anlatır, motor uygular, Gemma sonucu yeniden anlatır" çift turu birçok eylemde teke iner. Yürüme, arama, alım satım ve görevlerde turlar hızlanır.

Seçenek tıklanınca Qwen'e hiç gerek kalmasın diye Gemma her seçeneğin yanına eylemini koyabilir. Bu ikinci aşamada düşünülebilir.

## Sistem istemi, bölüm bölüm

Karar türleri: **Kalsın**, **Qwen** (Gemma'dan çıkar, Qwen istemine girer), **Kısalt**, **Sil**.

| Bölüm | Karakter | Karar | Not | Kazanç |
|---|---|---|---|---|
| Giriş + DÜNYANIN KURALLARI | 1.374 | Kısalt | "Uydurma" kuralı OLGULAR'da tekrar ediyor, ikisi birleşsin. Kişilerin kendi iradesi kuralı 3 yerde var (burada, devriye, yerleşim), tek yerde kalsın. | ~400 |
| OLGULAR, TEKRAR, DİSİPLİN | 2.092 | Kısalt | Anlatı kalitesinin özü, kalmalı. "Belirsizse eylem null" satırı Qwen'e geçer. | ~500 |
| DİL | 482 | Kısalt | Goblin örneği kalsın, gerisi bir cümle. | ~200 |
| ZAMAN | 624 | Kalsın | gecenDakika Gemma'da kalıyor. "Eşya yoktur" satırı OLGULAR'a taşınsın. | ~0 |
| ZAR | 1.072 | Kısalt | Zar isteme kararı Gemma'da kalsın. Beceri listesi (~400 kr) şemaya enum olarak girsin, metinden çıksın. | ~450 |
| MOTORUN UYGULADIĞI EYLEMLER | 1.583 | Qwen | Tamamı. Gemma'ya tek satır kalır: "Motor notunda eylem sonucu varsa onu anlat, sonucu değiştirme." | ~1.450 |
| KARŞILAŞMA VE DÖVÜŞ | 1.510 | Qwen + Kısalt | Saldır/kaç/saklan/konuş JSON'ları Qwen'e. Devriyenin ilk hamleyi yapması kalsın (kısaltılarak). | ~800 |
| YERLEŞİMDE | 1.658 | Qwen + Kısalt | mekan/konus/tutum biçimleri Qwen'e. "Tutum" kararını Qwen yerine sonraki aşamada izlenim ile birleştirmek daha doğru (aşağıda). Kişi davranışı kuralları kalsın. | ~800 |
| TİCARET | 798 | Qwen | al/sat/calis biçimleri Qwen'e. "Fiyat uydurma" tek satır kalsın. | ~600 |
| PARTİ VE YOLDAŞLAR | 2.402 | Qwen + Kısalt | davet/yoldas/yaklas ve 14 konu adı Qwen'e (~1.300). Yoldaş kişiliği, romantik sahne sınırı, esire romantik ilişki olmaz kuralı kalsın. | ~1.400 |
| İŞLER, LONCA, KAMPLAR | 1.736 | Qwen | Neredeyse tamamı eylem biçimi. "Ödülü yalnızca motor verir" bir satır kalsın. | ~1.550 |
| ESARET | 222 | Qwen + Kısalt | İzinli eylemler Qwen'e, durum cümlesi kalsın. | ~120 |
| DAVRANIŞ | 743 | Kalsın (2. aşamada Qwen) | Aşağıdaki "Sonradan etiketleme" bölümüne bakın. | 0 |
| BECERİLER, YETENEKLER, SERÜVENLER | 2.043 | Qwen + Kısalt | ogren/oku/uret/avla/yetenek/seruven/ceza/sir/gizli biçimleri Qwen'e (~1.500). "Motor bildirmeden ustalık yazma" ve "sırrı söyleme" kalsın. | ~1.550 |
| HAFIZA (anılar) | 859 | Kalsın (2. aşamada Qwen) | Anılara atıf kuralı kalmalı. | 0 |
| KARARLAR VE İZLENİM | 1.017 | Kısalt | Kararı değiştirme kuralı kalsın. `ver` eylemi Qwen'e. | ~200 |
| BEDEN, MOTOR NOTLARI, SEÇENEKLER, AÇILIŞ | 1.085 | Kalsın | Kısa ve gerekli. | 0 |
| YANIT BİÇİMİ | 237 | Kısalt | "eylem" alanı şemadan ve örnekten çıkar. | ~30 |
| **Toplam** | **21.557** | | | **~10.000 çıkar, ~11.500 kalır** |

## İstemin dışındaki kazançlar

- **Geçmişte yalnızca anlatı.** Geçmişteki Gemma yanıtları tam JSON (11.513 kr). Bunun yalnızca 7.358 karakteri anlatı. Seçenekler, eylem ve boş listeler bir daha işe yaramıyor. Geçmişe yalnızca `anlati` yazılırsa ~4.100 kr kazanılır. Biçim zaten JSON şemasıyla zorlandığı için örnek kaybı sorun olmaz.
- **Özetleme eşiği 24 → 16.** ~3.000 kr daha kazandırır. Eski olaylar özette kalır.
- **Dünya bilgisi her turda DURUM'da** (932 kr). Hiç değişmiyor. ~350 karaktere kısaltılıp sistem istemine taşınırsa önbellekte kalır.
- **+18 istemi** (2.241 kr), aynı kuralların uzun anlatımı. Yaklaşık yarıya iner.

## Sonradan etiketleme (2. aşama, isteğe bağlı)

`davranis`, `anilar`, `izlenim` ve konuşmadaki `tutum`, anlatı yazıldıktan sonra ikinci bir Qwen çağrısıyla çıkarılabilir. Bu, Gemma'dan ~2.000 kr daha alır. Ancak 1.7B'nin Türkçe ahlaki nüansı (yalan mı, kibarlık mı) ve "o kişinin gözünden tek cümle" gibi serbest metin üretmesi zayıf olabilir. Önce 1. aşamanın kalitesi görülmeli.

## Riskler

- **Qwen3-1.7B'nin Türkçesi.** Türkçeyi destekliyor ama ek ve çekimlerde ("Lyra'ya", "onunkini") ve dolaylı ifadelerde ("şunu da alayım") hata yapabilir. Önlemler: Ollama `format` ile JSON şeması (tür adları enum), düşünme kapalı (`think: false`), istemde 15-20 kısa örnek, emin değilse `belirsiz: true`. Belirsiz gelirse Gemma oyuncuya soru sorar. Kişi, mekân ve eşya adları da serbest yazdırılmadan motorun verdiği listeden seçtirilmeli.
- **Bağlam ihtiyacı.** "Evet", "onu al", "ikincisi" gibi yanıtlar için Qwen'e son anlatım ve seçenekler gitmeli. DURUM'un tamamı gitmemeli, yalnızca kimlik listesi gitmeli (~800 kr).
- **Kaçırılan eylem.** Qwen eylemi kaçırırsa Gemma sonucu uydurmaya kalkabilir. Bu yüzden "eylem yoksa sonucu olan olay yazma" kuralı Gemma'da güçlü kalmalı.
- **Anlatı denetçisi (narrationGuard) hâlâ gerekli.** Tekrar ve iç işleyiş sızıntısı (motor, zar, JSON) denetimleri aynen kalır. "Sonuçsuz eylem" denetiminin `hasAction` bilgisi artık Gemma'nın yanıtından değil Qwen'in çıktısından gelmeli.
- **VRAM ve hız.** 12B ile 1.7B birlikte yaklaşık 9-10 GB tutar. İkisi de `keep_alive` ile yüklü kalmazsa her turda model değişimi yavaşlatır. 1.7B kısa JSON için tur başına ~0,3-1 sn ekler. Çift turun teke inmesi bunu fazlasıyla karşılar.
- **Önbellek.** Sistem istemi değişince Ollama'nın önek önbelleği bir kez sıfırlanır. Sonra yine aynı çalışır.

## Önerilen sıra

1. Geçmişte yalnızca anlatı + özetleme 16 + dünya bilgisini taşıma. Qwen'siz, risk düşük, ~7.500 kr kazanç.
2. Sistem istemindeki tekrarları kısaltma. ~2.500 kr.
3. Qwen ön modeli ve eylem kurallarının taşınması. ~8.500 kr ve çift turun teke inmesi.
4. (İsteğe bağlı) Sonradan etiketleme.

## Yan gözlem

Örnek turda Lyra sahnede olduğu hâlde DURUM'da onunla ilgili bir satır görünmüyor (son notta "Lyra Vey partinde değil" deniyor). Gemma onu yalnızca geçmişten hatırlıyor. Ayrıca bakılmaya değer olabilir.
