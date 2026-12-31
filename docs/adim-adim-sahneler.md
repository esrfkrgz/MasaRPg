# Adım adım sahneler

Anlatıcı kendisine verilen her şeyi tek cevapta tüketir. Motor bir sahnenin sonucunu baştan verirse sahne sonuca atlar. Bu yüzden sahneler `src/narrator/beats.ts` ile küçük adımlara bölünür: her tur tek niyet, sonraki adım ancak oyuncu karşılık verince.

## Kurallar

- Anlatıcıya yalnızca o turun adımı gider. Söylenmemiş şeyler "HENÜZ YOK" diye yazılır.
- Oyuncu bir şey demezse sahne beklemede kalır, aynı adım yinelenmez.
- Kaba söz sahneyi ilerletmez, güveni düşürür.
- Öğrenme, eşya, zar ve görev ilerlemesi kendi adımında işlenir, daha önce değil.
- Önerilen karşılıklar yalnızca o adıma aittir.

## Kullanan yerler

| Sahne | Adımlar | Kod |
|---|---|---|
| Lyra ile tanışma | dövüş sonrası, yol, sığınak | `openingTalk.ts`, `openingQuest.ts` |
| Yolda ya da şehirde yardım edecek kişi | fark eder ve sorar → teklif eder → istenirse yapar | `npcMind.ts` (`offerBeat`) |
| Yoldaşın sırrı | işaret → parça parça anlatır → ne düşündüğünü sorar | `party.ts` (`storyTurn`) |
| Yerleşim işi | neden gerekiyor → şartlar (bir kez pazarlık, zarla) → anlaşma | `dealings.ts`, `quests.ts` |
| İşin yapılması | her aşamanın adı ve sonucu var; başarısız aşama geçilmez, iş aksamış sayılır | `quests.ts` (`STAGES`) |
| İşin teslimi | nasıl gittiğini sorar → ödeme ve tepki; temiz işe %15 fazladan, çok aksayan işe soğuk karşılık | `dealings.ts`, `quests.ts` (`qualityOf`) |
| Darda kalan oyuncu | fark eder ve sorar → şartını söyler → borç, iş, pazarlık ya da ret (`zor-durum-ve-koz.md`) | `dealings.ts`, `plight.ts` |
| Ders | yoklama → gösterme → deneme (zar) → olmadıysa düzeltme ve ikinci deneme | `dealings.ts`, `learning.ts` |
| Yoldaşın kişisel işi | açar → oyuncu kabul ederse zar → sonuç | `party.ts` (`checkQuest`, `endStory`) |

Bilerek dışarıda kalanlar: durumu çok ağır oyuncuya hemen yardım edilir; devriye yardımını beklemez; düşmanlı kişisel iş hemen dövüşe girer; panodaki ve tek seferlik işler görüşmesiz alınır ve verilir. Serüvenler (`questEngine.ts`) bağlı değil.

## Kendi kararı

Bu mekanikte sırası olmayan, cevap ya da soru borcu da bulunmayan kişi turu boş geçirmez (`initiative.ts`). Yapay zeka üç şey önerir; motor olamayacakları (eşya ve para verme, saldırı, oyuncunun bilmediği yerler, yakın zamanda yapılanlar) eler; kalanlar `decision.ts` ile kişiliğe göre ağırlıklı zara girer. Oyuncu biriyle konuşunca her seferinde, kimseye bir şey demediğinde en çok üç anlatımda bir çalışır. Yalnızca Ollama ile; öneri gelmezse kişi eski tutumuyla konuşur.

## Yeni sahne eklemek

1. Kaydolan bir yere `BeatState` koy, `setBeat(s, ilkAdım)` ile başlat.
2. Her adımı `Beat` olarak yaz: `niyet`, gerekirse `hareket`, `yok`, `options`.
3. Tur başına bir kez `turnBeat(s, söz varsa hearPlayer(...), sonraki)` çağır. `sonraki(adım, duyulan)` bir sonraki adımı seçer; dallanma burada yapılır.
4. `beatIntent(adım, s)` metnini kişinin KARARLAR satırına koy.
5. Önerilen karşılıklar `readByWords` ile modelsiz okunabilmeli, yoksa kabul edilen iş motorda gerçekleşmez.

Denemek için: `npx tsx scripts/karar/adimlar.ts`, `npx tsx scripts/karar/isler.ts`
