# Anlatıcı ve oyuncu eylemleri: plan

## Kurallar (Esref)
- Oyuncu yalnızca karakterinin bildiğini görür.
- Zaman yalnızca oyuncunun eylemleriyle ilerler. Anlatıcı süreyi söyler ("2 dakika geçti"), motor dünyayı o kadar ilerletir.
- Anlatıcı yerel Ollama modelidir (`gemma4-heretic:12b`, düşünen model).
- Zarı motor atar. Anlatıcı zar ister, oyuncu düğmeye basar, sonuç anlatıcıya bildirilir.
- Anlatıcı dünyayı yalnızca motorun verdiği, oyuncunun görebildiği kadarlık özetten okur; bilmediğini uydurmaz.
- Karakter adları Türkçe değildir.

## Aşamalar
1. **Temel döngü (bitti)**: Yeşilkoru'ya ~5,3 saat uzaklıkta, kuzeydeki sık ormanda başlangıç;
   eylemle ilerleyen zaman (yürüyüş ve anlatıcının söylediği süre); anlatıcı paneli; motorun attığı d20;
   görünür durum özeti (`src/narrator/worldBrief.ts`); Ollama bağlantısı (Vite `/ollama` yönlendirmesi).
2. **Eylemlerin dünyaya etkisi (bitti)**: haritaya tıklayarak yürüme kaldırıldı. Anlatıcı yanıtında bir
   `eylem` döndürür (yuru, dinlen, uyu, ara, ic, ye); motor uygular (`src/narrator/actions.ts`).
   Yürüyüşte her 5 oyun dakikasında bir olay zarı atılır; yeni arazi görmek, yakında hayvan, goblin kampı,
   yerleşime girmek, havanın kararması, kötü bir adım (yalın ayak) ya da bir şey fark etmek yürüyüşü durdurur.
   Açlık, susuzluk, yorgunluk ve uyku zamanla değişir (`needs.ts`); 70 ve 90 eşikleri yürüyüşü durdurur,
   anlatıcı hatırlatır. Aramada ne bulunacağına arazi ve mevsime bakarak motor karar verir.
3. **Arazi etkileri, karşılaşmalar ve dövüş (bitti)**: yokuş hız ve yorgunluğu, hava/mevsim/gece beden
   ihtiyaçlarını etkiler. Her 5 dakikalık adımda tehlike zarı: yakın goblin kampı (yalnızca simülasyondaki),
   mazgalın tehlikesi ve devriye olasılığı karşılaşma doğurur; aç ya da saldırgan yırtıcılar saldırır.
   Dövüş (`src/narrator/combat.ts`): saldır, kaç, saklan, konuş; bütün zarları motor atar; ölen goblinler
   kamptan, ölen hayvanlar sürüden düşer. Silah yalnızca envanterdeki eşyadan gelir (değnek, taş, yumruk).
4. **Yerleşimde konuşma ve ticaret (bitti)**: yerleşime girince kapıda durursun; `mekan` eylemiyle
   şehrin mekânları arasında gezersin (`src/narrator/town.ts`). Bulunduğun mekândaki kişiler (sakinler,
   yetişkin yeni kuşak, yönetici aile kendi konağında, misafirler han ve pazarda) mizaç, ruh hâli, sana güveni,
   güveni yetiyorsa derdi ve görevi, sunabilecekleriyle anlatıcıya verilir; sırlar verilmez. Ad ancak
   tanışınca açılır. `konus` eylemi kişiyi tanışılmış sayar, kişinin hafızasına yazar ve güveni değiştirir.
   Şehirde konuşulan söylentiler de özete girer.
   Ticaret (`items.ts`, `trade.ts`): para bakır sikke (10 bakır = 1 gümüş, 10 gümüş = 1 altın). Eşyanın normal
   fiyatı yerleşimin fiyat endeksiyle çarpılır; satarken yarı fiyat. Mekânın türü ne satıldığını belirler.
   `al`/`sat` eylemleri, pazarlıkta motor Karizma zarı atar, satıcının güveni fiyatı etkiler. `calis` ile
   gündelik iş (saat başı ücret, yorgunluk). Çizme yalın ayaklığı bitirir, su tulumu suda dolar.
5. **Kayıt ve karakter oluşturma (bitti)**: `save.ts` dünya, oyuncu bilgisi, karakter, anlatıcı geçmişi,
   karşılaşma ve şehirdeki yeri IndexedDB'ye yazar ("oto": her anlatıdan sonra, "el": Kaydet düğmesi).
   Sayfa açılırken kayıt App'ten önce okunur (`main.tsx`). Açılış ekranı (`StartScreen.tsx`): Devam et,
   elle alınan kaydı yükle, Yeni oyun; yeni oyunda ad, görünüş, eski dünyadaki uğraş ve 36 puanlık dağıtım.
6. **Anlatıcı kalitesi (bitti)**: yanıt akışla gelir, anlatı yazıldıkça panelde görünür (`ollama.ts` `onDelta`,
   `partialNarration`). Geçmiş 24 mesajı aşınca en eski 12 mesaj arka planda kısa, olgusal bir özete katlanır
   (`summarizeHistory`); özet her çağrıda sistem mesajından sonra gider ve kayda girer.
