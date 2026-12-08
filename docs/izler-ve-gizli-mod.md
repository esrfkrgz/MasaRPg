# Doğada izler ve Gizli mod

Kod: `src/narrator/trails.ts`, panel `src/narrator/MovementPanel.tsx`. Durum `character.prog.trails` içinde (kayıt sürümü 5).

## İzler
- Oyuncu ve partisi yerleşim dışında yürürken ~20 dk / ~1 km'de bir iz bırakır. Yerleşim içinde iz yok.
- İz ömrü ~90 dk: kışın karlı zeminde ve çamurda daha uzun ve belirgin; yağmur, sağanak ve yağan kar daha çabuk siler.
- Elfler hiç iz bırakmaz (elf oyuncu, elf yoldaş, elf lonca üyesi, Yeşilkoru'dan yolcular).
- "ara iz" ile başkalarının izleri okunur: hayvanlar (eskisi gibi), goblinler, lonca partileri, yolcular, kendi peşindekiler; kaçak/kaçak avcı serüveni sürüyorsa onların izi (iz yolu +2).

## Takip
- Taze izlerine rastlayan goblin kampları (≤5 km) ve aç yırtıcılar (≤4 km) peşine düşebilir; ödül avcıları artık doğrudan çıkmaz, izini sürer.
- Takipçi saatte bir izi okumaya çalışır (zorluk = 8 + örtme − zemin + iz yaşı). İki kez kaybederse vazgeçer; yerleşime girersen goblin ve kurtlar bırakır, avcılar 12 saat bekler.
- Yetişirse karşılaşma çıkar. Oyuncu iz/sezgi atışıyla fark eder; fark etmezse anlatıcı da bilmez.

## Gizli mod
- Hareket panelinden ya da anlatıcıya söyleyerek (`{"tur": "gizli", "islem": "ac|kapat"}`).
- Yürüyüş %40 yavaş, daha yorucu; saatte bir gizlilik (ya da iz) atışı izleri örter. Elf olmayan her ek yoldaş -1, iz bilen ya da elf yoldaş +1.
- Goblin kampı yakınında rastlantı ihtimali yarıya iner.

## Serüvenler
- "Kampa iz bırakmadan": gizli mod +2, kapalıysa -3; başarısızlıkta kamp uyanır ve goblinler peşe düşer.
- "Tanığı takipçilerden kurtar": kabul edince kiralık takipçiler peşe düşer; başarısızlık mesafeyi kapatır.

## Panel
"Hareket" paneli yan panelde; başlığından sürüklenir, yan panele bırakınca geri takılır. Saydamlık: Ayarlar > Görünüm > Hareket.
