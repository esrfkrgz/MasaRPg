# Yol kesenle konuşma

Düşman karşıda ama dövüş başlamamışken geçen konuşma `src/narrator/parley.ts` ile yürür. Haydut, kaçak ve goblin aynı kuraldan geçer; adımlar `beats.ts` üstünedir.

| Oyuncu | Olan |
|---|---|
| Kabul eder | Mal alınır ya da iş başlar, sonra salınır. İtaat ikinci kez istenmez |
| "Bir şeyim yok" | Doğruysa mal istemekten vazgeçer, yük taşıtır ya da haber sorar. Yalansa zar atılır |
| Sorar | Ne istediğini ve nedenini söyler |
| Pazarlık eder | Bir kez zar; tutarsa istediği azalır |
| Reddeder | Zar; tutarsa çekilir. Tutmazsa önce son uyarı, ikincisinde dövüş, ilk hamle oyuncunun |
| Oyalanır | Bir kez bekler, sonra sıkıştırır, sonra çekilir |

- Amaçlar yalnızca mal, emek ve bilgidir. Kölelik, sadakat yemini ve cinsel karşılık yoktur, eklenmez.
- Ağır yaralıya yük taşıtılmaz. Yük taşırken kaçmak kolaylaşır.
- Yandaş her adımda bir hareketle görünür. Yara `scene.ts` ile her tur hatırlatılır.
- Oyuncu hamle yapmadan zar atılmaz; düşman karşısındaki bütün zarları motor atar.
- Devriye ve götüren korucular söyledikleri emri yinelemez, soruya cevap verir (`npcMind.ts`, `told`).

Denemek için: `npx tsx scripts/karar/yolkesen.ts`, gerçek modelle `npx tsx scripts/karar/yolkesen-gemma.ts`
