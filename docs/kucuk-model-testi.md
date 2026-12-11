# Küçük model testi: eylem ayrıştırıcı (2026-12-10)

Soru: Oyuncunun Türkçe cümlesini motor eylemine (JSON) çevirme işini 1.7B'lik bir model güvenilir yapabilir mi?

Betik: `scripts/kucuk-model-testi.mjs` (oyun kodunu kullanmaz). Çalıştırma: `node scripts/kucuk-model-testi.mjs [model ...]`, düşünmeyi açmak için `THINK=1`.
Kurulum: RTX 4070 (12 GB). Önce Gemma oyundaki ayarla yüklendi (num_ctx 16384), sonra küçük modeller. Sıcaklık 0, num_ctx 4096.
Test: 16 gerçekçi cümle, 3 sahne (orman + Lyra, goblin karşılaşması, Altınova pazarı). Doğru sayılmak için eylem türü ve beklenen alanların (yön, kişi, eşya, adet, dakika) hepsi tutmalı.

## Dört modelin karşılaştırması (en iyi kurulum: türe göre ayrı şema + 10 örnek, düşünce kapalı)

qwen3.5:0.8b kurulu değildi, kurulu olan **qwen3.5:2b** test edildi. Qwen3 1.7B ve LFM3 sonuçları aynı betik ve aynı 16 cümleyle yapılmış ilk turdan alındı.

| Model | Doğru (16) | Belirsiz cümleler (2) | Geçerli JSON | Süre medyan / en çok | Gemma 12B ile birlikte |
|---|---|---|---|---|---|
| **gemma4:e2b-it-q4_K_M** | **10** | 0 | 16/16 | 82 ms / 190 ms | Sığdı. Kartta 11,6 / 12 GB dolu, sınırda. Üçüncü bir model yüklenince Gemma 12B boşaltıldı. |
| qwen3:1.7b | 8 | 0 | 16/16 | 75 ms / 122 ms | Sığdı (1,5 GB) |
| qwen3.5:2b | 4 | 0 | 16/16 | 161 ms / 231 ms | Sığdı (2,3 GB) |
| LFM3 1.7B Q4_K_M | 4 | 0 | 16/16 | 193 ms / 324 ms | Sığdı (1,2 GB) |

Gemma E2B'nin doğru yaptığı ve Qwen3'ün kaçırdığı cümleler: izleri incelemek, Yeşilkoru'ya yolculuk, kaçmak. E2B'nin hataları:
- Lyra'ya su sormak "su ara" oldu.
- Davet etmek "konuş" oldu.
- "3 saat uyuyorum" 180 dakika doğru, ama "dinlen" oldu.
- "Hana gidiyorum" `mekan: han` oldu (kimlik `tavern` olmalıydı).
- İki belirsiz cümle yine "güneye yürü" oldu.

Dördü de belirsiz cümleleri tanıyamadı. Bu, küçük modelin tek başına karar vermesinin önündeki asıl engel.

`ollama ps` Gemma E2B'yi 325 MB gösteriyor ama gerçek kart kullanımı çok daha fazla. Gemma 12B ile birlikte kartta 11,6 GB dolu. qwen3.5:2b de yüklüyken Ollama Gemma 12B'yi bellekten attı. Oyunda yalnızca bu ikisi açık kalmalı.

## İlk tur (Qwen3 1.7B ve LFM3)

| Deneme | Qwen3 1.7B | LFM3 1.7B (Q4_K_M) |
|---|---|---|
| 1. Düz şema (tüm alanlar zorunlu, null olabilir) | 7/16, alanlar çöple dolu | 0/16 (yanıt boş; LFM3 düşünen bir model, düşünce kapatılmadan JSON gelmiyor) |
| 2. Düz şema (yalnızca tur zorunlu), düşünce kapalı | 4/16 | 1/16 |
| 3. **Türe göre ayrı şema + 10 örnek**, düşünce kapalı | **8/16** | 4/16 |
| 4. Deneme 3 + düşünce açık | 5/16, 2 yanıt boş | denenmedi |
| Geçerli JSON (3. deneme) | 16/16 | 16/16 |
| Süre, ısınmış (3. deneme, medyan / en çok) | 75 ms / 122 ms | 193 ms / 324 ms |
| Süre, düşünce açık | 2,7 sn / 6,1 sn | |

**VRAM:** Üçü birlikte sığdı: Gemma 7,2 GB, Qwen 1,5 GB, LFM 1,2 GB, toplam ~9,9 GB, hepsi %100 GPU. Hiçbiri boşaltılmadı.

## Qwen'in hataları (3. deneme)

- **"Belirsiz" hiç seçilmedi.** "Şuraya gidelim" Yeşilkoru'ya gidiş oldu, "Onu yapıyorum" Lyra ile konuşma oldu. En tehlikeli hata bu, çünkü motor yanlış eylemi sessizce uygular.
- **Sayılar:** "3 saat uyuyorum" `dinlen, dakika: 3` oldu. Saat dakikaya çevrilmedi, uyumak da dinlenmekle karıştı.
- **Yer türü:** Bilinen yerleşime gitmek `yolculuk` yerine `mekan` oldu. "Hana gidiyorum" ise kuzeye yürümek oldu.
- **Kimlik:** Bir kez `yd_lyra` yerine `<kd_lyra>` yazıldı (örnekteki `<kimlik>` kalıbını kopyaladı).
- "İzleri inceliyorum" gizli moda, "koşuyorum" (kaçmak) yürümeye döndü.

LFM3 neredeyse rastgele: "fırıncıdan ekmek alıyorum" saldırı, "Lyra'ya soruyorum" kaçış oldu.

## Değerlendirme

1.7B'lik iki model de bu iş için yeterli değil. En iyisi yarı yarıya doğru ve belirsiz cümleleri tanıyamıyor. Plandaki "eylem kurallarını Gemma'dan tamamen çıkar" adımı şu hâliyle Gemma'nın bugünkü doğruluğunu düşürür. Düşünceyi açmak da yardım etmedi, hem yavaşladı hem kötüleşti.

Testten çıkan yararlı bulgu şu: **Türe göre ayrı şema** (her eylem türü yalnızca kendi alanlarına izin veriyor, `anyOf`) en büyük farkı yarattı (4/16 → 8/16). Ollama bunu sorunsuz zorluyor.

## Öneri

1. **Gemma'nın yanıt şemasındaki `eylem` alanını türe göre ayrı şemaya çevir.** Model yanlış alan yazamaz hâle gelir. Sistem istemindeki eylem biçimi anlatımlarının bir kısmı (alan adları, izinli değerler) şemaya geçer ve istemden kısaltılabilir. Küçük model gerekmez, risk düşük.
2. Küçük modeller arasında en iyisi **gemma4:e2b** (10/16). Ama belirsiz cümleleri tanıyamadığı için tek başına karar veremez, en fazla "ikinci görüş" olabilir (madde 3). Bellek de sınırda. Küçük model fikri sürecekse bir sonraki aday **qwen3:4b** (~2,6 GB). Gemma ile birlikte ~10 GB eder, sığar. Aynı betikle 5 dakikada denenebilir. %90'ın altında kalırsa bu yoldan vazgeçmek doğru olur.
3. Başka bir seçenek, küçük modeli ayrıştırıcı olarak değil **ikinci görüş** olarak kullanmak. Gemma'nın seçtiği eylemle küçük modelinki uyuşmazsa motor oyuncuya kısa bir soru sorar. Ancak bu da ancak 4B ve üstünde anlamlı olur.
