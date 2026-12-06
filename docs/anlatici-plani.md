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
2. **Eylemlerin dünyaya etkisi**: anlatıcının yanıtı yapılandırılmış eylemler de döndürür (yürü, dinlen, uyu,
   ara, ye, bir şey al); motor bunları uygular (konum, görüş, açlık/yorgunluk, envanter). Ağaca tırmanmak görüşü
   gerçekten genişletir; aramada neyin bulunacağına motor karar verir.
3. **Karşılaşmalar**: görüş alanına giren hayvanlar, yolcular, devriyeler ve goblinler yürüyüşü keser;
   anlatıcıya bildirilir. Basit dövüş kuralları (can, saldırı zarı, kaçma).
4. **Yerleşimde konuşma**: tanışılan kişilerle anlatıcı üzerinden konuşma; kişinin bildikleri ve kişiliği
   motordan gelir; söylentiler ve ticaret.
5. **Kayıt ve karakter oluşturma**: dünya + oyuncu bilgisi + anlatıcı geçmişinin kaydı; karakter oluşturma ekranı.
6. **Anlatıcı kalitesi**: geçmiş özetleme (bağlam büyüdükçe yanıt yavaşlıyor), akışlı (stream) yanıt.
