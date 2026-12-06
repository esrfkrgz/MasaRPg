# Lonca Partileri ve Üyeleri

Kod: `src/guildMembers.ts` (üyeler, kasa, kadro hayatı), `src/guildSimulation.ts` (ilan seçimi,
çatışma, dönüş), arayüz `src/PartyMembersView.tsx` (lonca paneli, harita kartı, han listesi).

## Üyeler
Her `AdventurerParty` artık `members` listesi taşır; `memberCount` ve `rosterSummary` bu listeden
hesaplanır (`syncParty`). Üye: kimlik, ad (Türkçe olmayan; elflere elfçe, hayvan-soylulara Türkçe
klan soyadı), ırk, rol (`ön saf`, `mızrak`, `okçu`, `şifacı`, `izci`, `büyücü`), doğum anı (yaş),
mizaç (cesur, temkinli, açgözlü, sadık, sinirli, merhametli), ustalık, bağlılık, sağlık/yara,
kişisel kese, parti içi ilişkiler, memleket, kısa geçmiş.

- Başlangıç kadroları: Demir Kalkan Çaylakları (4), Bakır Ok İz Sürücüleri (4), Gümüş Mızrak
  Bölüğü (5), Şafak Kılıcı Muhafızları (6). Yedek havuzda 12 adlı aday var; tükenince rastgele
  adlarla aday üretilir. Kadro, eski kayıtta yoksa `ensureGuildRoster` ile kurulur.
- Portreler: üretilmedi (isteğe göre). Herkes siluet + "Yükle" düğmesiyle görünür;
  `portraits/guild/<id>.png` eklenip `scripts/portrelerHazirla.py` çalıştırılırsa kendiliğinden gelir.

## Mekanik etkiler
- **Güç:** `partyPower` = ustalık / rütbe tabanı × teçhizat × kadro doluluğu × rol dengesi (0,45–1,45).
  Kamp çatışmasında hasar, kaçış şansı ve büyük kampı yenebilme buna bağlı.
- **Mizaç:** açgözlüler yüksek ücrete, cesurlar riske koşar; temkinliler riskten kaçar, yaralıyken
  bilinmeyen kampa gitmez, erken çekilir. Kadro yarıya inmişse tehlikeli işe çıkılmaz.
- **Şifacı:** en iyi şifacının ustalığı iyileşme süresini ve ölüm riskini düşürür; merhametliler
  küçük bir katkı yapar.
- **Yaralar ve ölüm:** her sefer sonucu bir şiddet derecesine çevrilir (hafif, orta, ağır, bozgun);
  yaralanan üyeler rol ve mizaca göre seçilir, ölüm yalnızca ağır yarada ve düşük ihtimalle olur.
- **Tecrübe:** zafer ve zor işler ustalık kazandırır; rütbenin işleri belli bir düzeyden sonra
  öğretmez (C partisi ~60'ta tıkanır), bu da terfiyi anlamlı kılar.

## Kasa
- Günlük gider üye başına C 30, B 36, A 42 Bakır (+yaralı 5, ağır yaralı 14).
- Dönüşte `settleAccounts`: borç ödenir, kasa yedeğin üstündeyse yıpranmış teçhizat yenilenir,
  fazlanın %70'i üyelere pay olarak dağılır. Yedek: C ~70, B/A ~110 günlük gider.
- Kasa boşsa gider borca yazılır. Borç 14 günü geçince sadık/bağlı üyeler kendi keselerinden
  kasaya para koyar; 60 günü geçerse parti dağılır.
- Kasası incelen B/A partisi küçük işlere de bakar (A partisi düşük ücretli C işini normalde almaz).

## Kadro hayatı (günde bir, 09:00)
- Kavga (yılda birkaç kez; sinirliler ve borç sıklaştırır) ilişkiyi bozar; arası çok kötü, bağlılığı
  düşük ve sadık olmayan üye ayrılır ve handa iş bekleyenlere katılır.
- Emeklilik: insan 46, hayvan-soylu 42, elf 650 yaşından sonra artan olasılıkla.
- Eksik kadro: önce handa bekleyenler, sonra loncaya yazılmak isteyen kartlı gençler
  (`notables.ts`), sonra havuz, sonra rastgele aday.
- Dağılma: 2 üyeden az kalırsa ya da borç yüzünden. C partisi 2'nin altına inerse ya da toplam 4'ten
  az parti kalırsa (en çok 6) yeni bir C partisi kurulur.
- Terfi: C→B ~1,5 yıl, 40+ görev, az çekilme, ortalama ustalık 50+, B en çok 2. B→A ~2,5 yıl,
  50+ görev, ustalık 70+, yalnızca loncada A partisi kalmadıysa. Ustalık tabanın 22 altına
  düşerse rütbe iner.
- Olaylar: lonca kayıtları, "Halk" olayları (ölüm, yeni parti, dağılma) ve söylentiler
  (`adventurer_death`, `party_feat`, `party_split`).

## Ekranda
- **Lonca paneli → Partiler:** her üye için küçük portre, rol, ırk, yaş, mizaç rozetleri, durum ve
  yara (kalan gün), ustalık ve bağlılık çubukları, can dostu / küs olduğu kişi; teçhizat, son pay,
  borç. Altta "Lonca defteri" (ölenler, ayrılanlar) ve handa iş bekleyenler. Sekme sayısı ve başlıktaki
  rütbe özeti canlı.
- **Haritada parti üstüne gelince:** üyelerin küçük portreleri, rol, yaş, mizaç ve durum kartı.
- **Altınova → Han · Lonca:** "Handaki Maceracılar" (handa bekleyen ya da yara saran partiler).

## 10 yıllık test (5 tohum)
| | Önce | Sonra |
|---|---|---|
| C yıllık kazanç / gider | ~2.700 / ~490 Altın | ~850–1.450 / ~550–650 Altın (üyelere 250–850 pay) |
| B yıllık kazanç / gider | ~4.400 / ~600 Altın | ~1.300–2.600 / ~650–900 Altın |
| A yıllık kazanç / gider | — | ~1.100–1.850 / ~950–1.190 Altın |
| 10. yıl kasası | 11.800–38.000 Altın (sınırsız birikim) | 75–310 Altın (fazlası pay olur) |
| Yıllık görev (parti başı) | ~100 | C 35–49, B 25–42, A 10–17 |
| Orman ilanı / yıl | ~270 | ~90–100 |
| Ölüm (10 yıl) | yok | 4–12 (çoğu C partisi, kamp keşfi ve kurt işleri) |
| Terfi / dağılma (10 yıl) | yok | 0–3 terfi, 0–2 dağılma ve yerine yeni parti |

Testlerde goblin nüfusu 520–550 arasında kaldı. Yerleşimler 10 yılda: Altınova ~10.040 → 9.600–9.940,
Yeşilkoru ~12.050 → 11.800–12.140, Çamlıyuva ~2.220 → 1.950–2.280 (bir tohumda ara yıllarda 1.850'ye indi
ve geri toparlandı). Bu sürümle eski sürümü aynı tohumla karşılaştırmadım.
