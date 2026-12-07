# Parti ve yoldaşlar

Oyuncuyla birlikte yol alan yoldaşlar. Motor durumu tutar ve zarları atar; anlatıcı yalnızca oyuncunun bildiği kadarını ve kişinin nasıl davrandığını anlatır.

## Dosyalar
- `src/narrator/companions.ts`: elle yazılmış altı gezgin (Lyra Vey, Rowan Holloway, Sera Quill, Torvin Ashgrove, Mirelle Dawnbrook, Aurek Dunmore). Kişilik eksenleri, davranışlara tepkiler, korkular, sırlar (güvenle açılır), romantik eğilim, dövüş değerleri, nerede bulunduğu ve kişisel görev basamakları.
- `src/narrator/party.ts`: parti motoru. Durum, ilişkiler, saatlik/günlük kararlar, olaylar, davet, yoldaşla konuşma, romantik yakınlaşma, dövüş köprüsü, anlatıcı özeti.
- `src/narrator/PartyPanel.tsx`: yan paneldeki Parti kartı (değerler sözle).

## Nasıl işler
- **Katılma:** Gezginler kendi mekânlarında (Rowan Altınova hanı, Aurek Altınova kervan sarayı, Sera Söğütçay pazarı, Torvin Çamlıyuva avcıları, Mirelle Başakbükü korusu) ya da yolda (Lyra, Yeşilkoru'nun 20 km yakınında ormanda) bulunur. Önce konuşup tanışmak, sonra "davet" gerekir; güven ve karizma zarı karar verir. Yerleşim sakinleri de güvenleri 25+ ise katılabilir ama birkaç gün sonra evlerini özlerler. En çok 4 yoldaş.
- **İlişkiler:** Oyuncuyla güven, sevgi, gerginlik, gizli çekim ve bağ basamağı (yabancı → tanıdık → arkadaş → yakın dost → ilgi var → flört → sevgili → bağlı). Yoldaşlar arasında sevgi, gerginlik ve kendi romantik basamakları; mizaç uyumu her gün etkiler.
- **Davranışa tepki:** Anlatıcı her turda oyuncunun davranışını etiketler (`davranis`: yardim, yalan, acimasizlik, cesaret…). Her yoldaş kendi değerine göre takdir eder ya da itiraz eder.
- **Kendi kararları:** Korkuları bağlamdan tetiklenir (gece ormanı, kurt sürüsü, derin su, kalabalık, muhafız…), gerilim birikir, "buradan gidelim" der. Birkaç günde bir istek çıkarır (dinlenme, han, pay, kendi işi için bir yerleşim). Karşılanmayan istek ve gerginlik birikirse önce uyarır, bir gün sonra partiden ayrılır.
- **Romantik ilişki:** Herkes yetişkin. Uyum (yönelim, açıklık), basamak, karşı tarafın temposu (yavaş/orta/hızlı), ruh hâli, baş başa olmak ve karizma zarı karar verir. "Hayır"dan sonra bir gün içinde üstelemek güveni ciddi düşürür. Sevgiliyken başkasıyla yakınlaşmak kıskanç biri için aldatmadır. Çekim yüksekse yoldaş kendisi açılmak ister. Yakınlık sahnesi kararır, ayrıntı yazılmaz.
- **Karşılaşmalar:** Ateş başı sohbeti, nöbette ses, iki yoldaşın tartışması, dostluk, iz sürme, şehirde tanınma, handa zar, yolda yorgunluk, hediye, kıskançlık, açılma anı ve yolda yolcuyla karşılaşma. Kişisel görev basamakları güven, yer ve bağlama göre kendiliğinden başlar; bazıları zar, bazıları dövüş ister.
- **Dövüş:** Yoldaşlar saldırır, şifacı yara sarar, düşmanlar onları da hedef alır. Korkusu bu düşmansa cesaret zarı atar (donar ya da kaçar). Baygın düşebilir, ağır darbede ölebilir. Oyuncu bayılınca ayakta kalan bir yoldaş onu sürükleyip kurtarır.

## Anlatıcı eylemleri
- `{"tur": "davet", "kisi": kimlik}`
- `{"tur": "yoldas", "kisi": kimlik, "konu": sohbet|gecmis|dert|teselli|hediye|pay|ozur|elestir|istek_kabul|istek_ret|gorev|kov}`
- `{"tur": "yaklas", "kisi": kimlik, "seviye": iltifat|flort|itiraf|opucuk|yakinlik|soz}`
- Yanıtta her zaman `davranis: [...]`.

## Geliştirici
- `__masaDev.recruit('yd_lyra')`: birini doğrudan partiye alır. `__masaDev.getParty()`: durum.
- Kayıt: `SaveData.party` (eski kayıtlar yeni parti ile açılır). Karakterde `gender` alanı (karakter oluşturmada seçilir).

## Karakter hafızası

`src/narrator/personalMemory.ts`: her kişinin oyuncuyla yaşadıklarına dair kendi anıları (kayıtta `memories`).

- Anı = kısa özet + önem (1–5) + tür (olay, söz, iyilik, kötülük, konuşma, duygu, özet). Kişi başına en çok 18; taşınca bir günden eski, önemi ≤ 3 olanlar "Eski anılar" özetinde birleşir, 4–5 önemliler korunur.
- Kim yazar: motor (tanışma, yoldaş olayları, davranış tepkileri, romantik anlar, aldatma, azat…) ve anlatıcı (`anilar` alanı: konuşmada verilen söz, anlatılan sır, hakaret, duygusal an). Anlatıcının yazdığı anı yalnızca o an yanında ya da orada olan birine kaydedilir.
- Sakinden gelen yoldaş (`sk_<id>`) sakinin kendi anılarını paylaşır.
- Anlatıcı her kişiyi yalnızca kendi anılarıyla görür ("seninle ilgili hatırladıkları"); tanışılmamış kişilerin anıları gösterilmez.
- Kendiliğinden anma: yoldaş iki günde bir en fazla bir kez, önemli (≥3) bir anıyı açar; aynı anıyı bir hafta tekrar etmez.
