# Beceriler, yetenekler ve serüvenler

Bütün oyuncu ilerlemesi `character.prog` içinde durur; kayıtla birlikte saklanır (kayıt sürümü 4, eski kayıtlar otomatik yükseltilir).

## Dosyalar
- `src/narrator/skills.ts`: 27 beceri (5 aile), düzey/xp, toplam sınır 48, azalan kazanç, zar katkısı en çok +3, kapı (4. düzeyden sonra öğretmen, 7'den sonra usta ve ustalık sınavı), körelme (45 gün), yetenekler (perk), soy özellikleri, gizli doğuştan güç, kalıcı yaralar, unvanlar, fraksiyonlar, kelle, geçici etkiler, `skillCheck`, geçmişler.
- `src/narrator/learning.ts`: öğretmenler (meslekten), yoldaş öğretmenler, izleyerek öğrenme, ücretli/bedava ders, rakip ustalar, kitaplar.
- `src/narrator/crafting.ts`: tarifler, yemek etkileri, adlı eşyalar («...»), avlanma (sürü ya da küçük av), mevsimlik toplayıcılık.
- `src/narrator/questEngine.ts`: serüven üreticileri (olay + hedef + engel, birden çok beceri yolu, yalancı iş veren, ahlaki karar, rakip parti, dünyayı değiştiren sonuç), ustalık sınavı, yara tedavisi arayışı.
- `src/narrator/progressStep.ts`: saatlik/günlük adım (körelme, serüvenler, kelle avcıları), yetenek kullanımı, anlatıcı özeti.
- `src/narrator/SkillsPanel.tsx`: yan paneldeki "Beceriler" kartı.

## Anlatıcı eylemleri
`ogren` (islem `izle`), `oku`, `uret`, `avla`, `yetenek` (sec/kullan), `seruven` (kabul/yol/sorgula/karar/teslim/birak), `ceza` (ode). Zar isteğinde `beceri` alanı.

## Denge (10 yıllık bot)
Toplam beceri 1. yıl ~31, 10. yıl ~40 (sınır 48); tek beceri en çok 6 (öğretmensiz). Hata yok.
