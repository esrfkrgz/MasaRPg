# Anlatıcı notları: söylenen kapanır

Motorun anlatıcıya gönderdiği her not üç türden biridir:

| Tür | Örnek | Ne zaman biter |
|---|---|---|
| Olay | su verdi, şehre soktu | bir kez anlatılınca |
| İstek | soru, teklif, emir, uyarı | söylenince; oyuncu cevap verince kapanır |
| Durum | mesafeli, yanında yürüyor | sürer, ama kimseye yeni bir şey yaptırmaz |

- Bir kişiye bir turda tek emir gider.
- Yeni emir `npcMind.ts` içindeki `once()` ile yazılır. Anlatı gerçekten yazılınca `notesTold()` gösterilenleri kapatır; model hata verirse hiçbir şey kaybolmaz.
- Soru: soruldu → cevap geldi, tartılır → karar. Karşı soru en çok bir tur bekletir.
- Silah çekmiş devriyeye teslim olmak: `arrest.ts`. Yeşilkoru'da gözaltı; başka yerde ceza sorulur, yetmezse üstteki para sayılır ve kalanı borç kalır.
- Denetim: `npx tsx scripts/karar/tekrar.ts` (modelsiz), `tekrar-gemma.ts` (yerel modelle). Yeni sahne yazan `tekrar.ts` içine bir satır ekler.
