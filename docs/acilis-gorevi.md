# Açılış görevi: ormandaki yalnız elf

Kod: `src/narrator/openingQuest.ts`. Durum `character.opening` içinde saklanır. Yalnız yeni oyunda başlar; eski kayıtlarda alan yoktur ve görev hiç açılmaz.

- **Akış:** batıya ~25-30 dk yürüyüş → ölü goblinler ve izler → iz sürme zarı (10; her kayıpta kolaylaşır, yeniden denenir) → 4 goblinin sıkıştırdığı Lyra → yardım ya da kaçış → sığınak.
- **Ses:** iz en az bir kez kaybedildiyse, oyuncu herhangi bir yöne yürümeye başlayınca (ilk 5 dk) bir kadının bağırışını duyar ve durur. Sese gitmek seçimdir, zar istemez. Aldırmayıp uzaklaşırsa ses orada kalır, yaklaşınca yeniden duyulur.
- **Konuşma adım adım** (`src/narrator/openingTalk.ts`): motor her turda anlatıcıya tek küçük niyet verir, söylenmemiş şeyleri "HENÜZ YOK" diye yazar. Dövüşten sonra: soru → kısa teşekkür → gidecek yer → davet; yolda bir mola; sığınakta: yer → su ve ad sorusu → adı → yemek → ders teklifi. Adım, oyuncu bir şey söyleyince ya da yapınca ilerler. Kaba söz ilerletmez, güveni düşürür. Bu sürede `npcMind` Lyra'ya kendi kararını katmaz. Adımların ortak kuralı: `docs/adim-adim-sahneler.md`.
- **Dövüş:** Atılış ayrı bir turdur; ilk vuruş oyuncunun seçimidir. Lyra bir goblini hemen öldürür, ikisini oyalar. Oyuncu birini indirince kalanlar kaçar. Oyuncu düşerse Lyra onu sığınağa taşır. Kaçan goblinler 4-6 gün sonra dönebilir.
- **Lyra kaybolmaz:** izler bulunmadan süre işlemez. Oyuncu kaçarsa ya da onu bırakırsa sığınağında yaşamayı sürdürür; ilişki yalnızca daha soğuk başlar.
- **Sığınak:** su, yemek, rahat uyku ve dersler (iz sürme, otlar, yön bulma, avcılık). Güven 40 olunca partiye katılır; partiden ayrılırsa sığınağa döner.
- **Deneme (model gerekmez):** `npx tsx scripts/karar/acilis.ts [kayıt]`
