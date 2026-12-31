# Karar mekaniği

Bir karakterin oyuncuya cevabı üç adımda oluşur:

1. **Okuma** (`src/narrator/reading.ts`): oyuncunun sözü etiketlenir (ne istiyor, hangi tonla, karşıdakine nasıl geldi). Açık sözler kelimelerden tanınır; tanınmayanı model birkaç kapalı soruyla etiketler. Anlaşılmazsa kişi ne demek istediğini sorar.
2. **Karar** (`src/narrator/answer.ts` → `src/narrator/decision.ts`): motorun bildiği gerçekler 0-10 puanlara çevrilir. Güdü = durum × huy / 10. Bir seçeneğin gücü en güçlü nedeni + ötekilerin yarısıdır. Öndeki %30 açıksa kesin, yakınsa zar. Karar, puanlar değişene kadar hatırlanır.
3. **Söz**: model yalnızca verilmiş kararı o kişinin ağzından söyler ("BU TUR NİYETİ").

Karar `npcMind.ts` içinde kişinin tutumu olur; kendiliğinden davranışı ile cevabı çelişmez. Partiye katılma (`party.ts`) aynı kuralı kullanır.

Dokuz huy: merhamet, sorumluluk, çıkarcılık, cesaret, temkin, dürüstlük, sadakat, gurur, merak. Elle yazılmış kişilerde eksenlerden, ötekilerde sıfat, meslek ve küçük bir kişisel farktan gelir (`traitsOf`).

Sorusu ve cevabı olmayan turda kişi ne yapacağını `src/narrator/initiative.ts` ile seçer (`docs/adim-adim-sahneler.md`, "Kendi kararı").

## Denemek

- `npx tsx scripts/karar/senaryo.ts` (`-a` her kararı yazdırır): modelsiz kontroller
- `npx tsx scripts/karar/olc.ts [kayıt]`: modele giden metnin uzunluğu
- `npx tsx scripts/karar/gemma.ts [çıktı.json]`: gerçek modelle okuma, karara uyma ve süre

Yeni bir aşama eklenince üçü de yeniden çalıştırılır; yeni durumlar `senaryo.ts` dosyasına eklenir.
