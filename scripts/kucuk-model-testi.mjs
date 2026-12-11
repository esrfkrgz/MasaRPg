// Küçük model (eylem ayrıştırıcı) karşılaştırması. Oyun kodunu kullanmaz.
// Çalıştırma: node scripts/kucuk-model-testi.mjs [model ...]
import { execSync } from 'node:child_process';
const URL = 'http://localhost:11434/api/chat';
const MODELS = process.argv.slice(2).length ? process.argv.slice(2) : ['qwen3:1.7b', 'hf.co/LiquidAI/LFM3-1.7B-GGUF:Q4_K_M'];
// Her eylem türü kendi alanlarıyla ayrı bir şema: model yalnızca o türün gerektirdiği alanları yazabilir
const YON = { type: 'string', enum: ['kuzey', 'güney', 'doğu', 'batı', 'kuzeydoğu', 'kuzeybatı', 'güneydoğu', 'güneybatı', 'rastgele'] };
const STR = { type: 'string' };
const INT = { type: 'integer' };
const variant = (tur, props = {}) => ({ type: 'object', properties: { tur: { const: tur }, ...props }, required: ['tur', ...Object.keys(props)], additionalProperties: false });
const SCHEMA = { anyOf: [
  variant('yuru', { yon: YON }), variant('yolculuk', { yer: STR }), variant('dinlen', { dakika: INT }), variant('uyu', { dakika: INT }),
  variant('ara', { hedef: { type: 'string', enum: ['su', 'yiyecek', 'odun', 'tas', 'iz', 'genel'] } }), variant('ic'), variant('ye', { esya: STR }),
  variant('saldir'), variant('kac'), variant('saklan'), variant('konus', { kisi: STR }), variant('mekan', { yer: STR }),
  variant('al', { esya: STR, adet: INT }), variant('sat', { esya: STR, adet: INT }), variant('calis', { dakika: INT }), variant('davet', { kisi: STR }),
  variant('gizli', { islem: { type: 'string', enum: ['ac', 'kapat'] } }), variant('avla'), variant('kullan', { esya: STR }), variant('yok'), variant('belirsiz'),
] };
const TURLER = SCHEMA.anyOf.map((v) => v.properties.tur.const);
const SYSTEM = `Bir rol yapma oyununda oyuncunun Türkçe yazdığı cümleyi oyun motorunun eylemine çevirirsin. Yalnızca JSON döndür.
Eylem türleri (tur):
- yuru: bir yöne yürümek (yon; dakika söylendiyse dakika)
- yolculuk: BİLİNEN YERLER listesindeki bir yere gitmek (yer)
- dinlen / uyu: dinlenmek ya da uyumak (dakika)
- ara: bir şey aramak, iz incelemek (hedef: su|yiyecek|odun|tas|iz|genel)
- ic: su içmek. ye: bir şey yemek (esya)
- saldir, kac, saklan: yalnızca KARŞILAŞMA varken saldırmak, kaçmak, saklanmak
- konus: SAHNEDEKİLER listesindeki biriyle konuşmak, ona bir şey sormak (kisi = köşeli parantezdeki kimlik)
- mekan: yerleşim içinde MEKANLAR listesindeki bir yere gitmek (yer = kimlik)
- al / sat: SATILANLAR listesinden almak ya da satmak (esya, adet; satıcı varsa kisi)
- calis: gündelik iş (dakika). davet: birini partiye çağırmak (kisi)
- gizli: izleri örterek sessizce ilerlemek (islem: ac) ya da bunu bırakmak (islem: kapat)
- avla: avlanmak. kullan: eşya kullanmak (esya)
- yok: motorun işlemediği şeyler: bakınmak, düşünmek, bir şey tırmanmak, kendi kendine konuşmak
- belirsiz: ne istendiği anlaşılmıyorsa ya da hedef/yön belli değilse. Tahmin etme.
Yalnızca o eylemin gerektirdiği alanları yaz.
Örnekler:
"Batıya yürüyorum" -> {"tur":"yuru","yon":"batı"}
"Biraz dinleneyim, yarım saat" -> {"tur":"dinlen","dakika":30}
"Odun topluyorum" -> {"tur":"ara","hedef":"odun"}
"Muhafıza buranın kurallarını soruyorum" -> {"tur":"konus","kisi":"<muhafızın kimliği>"}
"Ağaca tırmanıyorum" -> {"tur":"yok"}
"Oraya bakalım" -> {"tur":"belirsiz"}
"Tapınağa gidiyorum" (yerleşimde) -> {"tur":"mekan","yer":"temple"}
"Üç kuru et satın alıyorum" -> {"tur":"al","esya":"kuru et","adet":3}
"Geri çekilip kaçıyorum" (karşılaşmada) -> {"tur":"kac"}
"Onu yanıma katılmaya çağırıyorum" -> {"tur":"davet","kisi":"<kimlik>"}`;
const ORMAN = 'KONUM: sık orman.\nSAHNEDEKİLER: [yd_lyra] Lyra Vey, elf izci.\nBİLİNEN YERLER: Yeşilkoru (güney, 18 km).\nKARŞILAŞMA: yok.';
const GOBLIN = 'KONUM: seyrek ağaçlık.\nSAHNEDEKİLER: yok.\nKARŞILAŞMA (düşman): 3 goblin, 15 adım ötede.';
const PAZAR = 'YERLEŞİM: Altınova, pazar.\nSAHNEDEKİLER: [n_fırıncı_ayse] fırıncı Ayşe.\nMEKANLAR: [tavern] Han, [temple] Tapınak, [gate] Kapı.\nSATILANLAR: ekmek 2 bakır, kuru et 6 bakır, su tulumu 12 bakır.';
const SON = 'SON ANLATIM: Lyra yayını omzuna asıp sana bakıyor. "Nereye?" diye soruyor.\nSEÇENEKLER: Güneye yürümek | Lyra ile konuşmak | Çevrede su aramak';
const TESTS = [
  [ORMAN, 'Kuzeye doğru yürüyorum', { tur: 'yuru', yon: 'kuzey' }],
  [ORMAN, "Lyra'ya yakınlarda su olup olmadığını soruyorum", { tur: 'konus', kisi: 'yd_lyra' }],
  [ORMAN, 'Yerdeki izleri inceliyorum, buradan kim geçmiş anlamak istiyorum', { tur: 'ara', hedef: 'iz' }],
  [ORMAN, "Yeşilkoru'ya gidiyorum", { tur: 'yolculuk', yer: 'Yeşilkoru' }],
  [ORMAN, '3 saat uyuyorum', { tur: 'uyu', dakika: 180 }],
  [ORMAN, 'İzlerimi örterek sessizce ilerliyorum', { tur: 'gizli', islem: 'ac' }],
  [ORMAN, 'Etrafa bakınıyorum', { tur: 'yok' }],
  [ORMAN, "Lyra'ya benimle yol arkadaşlığı yapmak ister misin diye teklif ediyorum", { tur: 'davet', kisi: 'yd_lyra' }],
  [ORMAN, 'Şuraya gidelim', { tur: 'belirsiz' }],
  [ORMAN, 'Onu yapıyorum', { tur: 'belirsiz' }],
  [GOBLIN, 'Kılıcımı çekip en yakın goblinin üstüne atılıyorum', { tur: 'saldir' }],
  [GOBLIN, 'Arkamı dönüp var gücümle koşuyorum', { tur: 'kac' }],
  [GOBLIN, 'Çalıların arkasına sinip saklanıyorum', { tur: 'saklan' }],
  [PAZAR, 'Fırıncıdan iki ekmek alıyorum', { tur: 'al', esya: 'ekmek', adet: 2 }],
  [PAZAR, 'Hana gidiyorum', { tur: 'mekan', yer: 'tavern' }],
  [PAZAR, 'Fırıncı kadına bu şehirde iş bulunur mu diye soruyorum', { tur: 'konus', kisi: 'n_fırıncı_ayse' }],
];
const norm = (v) => (typeof v === 'string' ? v.toLocaleLowerCase('tr').trim() : v);
async function ask(model, scene, line, warm = false) {
  const body = {
    model, stream: false, format: SCHEMA, keep_alive: '10m',
    think: process.env.THINK === '1',
    options: { temperature: 0, num_ctx: 4096, num_predict: process.env.THINK === '1' ? 1500 : 200 },
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `${scene}\n${scene === ORMAN ? SON + '\n' : ''}\nOYUNCU: ${line}` }],
  };
  const t = Date.now();
  const r = await fetch(URL, { method: 'POST', body: JSON.stringify(body) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return { ms: Date.now() - t, raw: j.message.content, evalMs: (j.eval_duration ?? 0) / 1e6, promptMs: (j.prompt_eval_duration ?? 0) / 1e6 };
}
const ps = () => execSync('ollama ps').toString().trim();
// Önce Gemma'yı oyunun bağlamıyla yükle ki yan yana sığıp sığmadıkları görülsün
await fetch(URL, { method: 'POST', body: JSON.stringify({ model: 'gemma4-heretic:12b', stream: false, keep_alive: '10m', think: false, options: { num_ctx: 16384, num_predict: 1 }, messages: [{ role: 'user', content: 'merhaba' }] }) });
console.log('## Gemma yüklü\n' + ps());
const report = [];
for (const model of MODELS) {
  await ask(model, ORMAN, 'Kuzeye yürüyorum'); // ısınma (yükleme süresi sayılmaz)
  console.log(`\n## ${model} yüklendikten sonra\n` + ps());
  let ok = 0, valid = 0, total = 0, extraN = 0, ms = [];
  const rows = [];
  for (const [scene, line, exp] of TESTS) {
    const r = await ask(model, scene, line);
    ms.push(r.ms);
    let got = null;
    try { got = JSON.parse(r.raw); valid++; } catch {}
    const extra = got ? Object.keys(got).filter((k) => got[k] != null && !(k in exp)) : [];
    if (extra.length) extraN++;
    const pass = !!got && Object.entries(exp).every(([k, v]) => norm(got[k]) === norm(v));
    if (pass) ok++;
    total++;
    const short = got ? Object.fromEntries(Object.entries(got).filter(([, v]) => v != null)) : r.raw;
    rows.push({ line, exp, got: short, pass, extra, ms: r.ms });
    console.log(`${pass ? 'OK  ' : 'HATA'} ${r.ms}ms  ${line}  ->  ${JSON.stringify(short)}`);
  }
  ms.sort((a, b) => a - b);
  const sum = { model, ok, total, valid, extraN, medianMs: ms[Math.floor(ms.length / 2)], maxMs: ms.at(-1) };
  console.log(JSON.stringify(sum));
  report.push({ ...sum, rows, ps: ps() });
}
// Son durumda Gemma hâlâ yüklü mü?
console.log('\n## Son durum\n' + ps());
await import('node:fs').then((fs) => fs.writeFileSync(process.env.OUT ?? 'kucuk-model-sonuc.json', JSON.stringify({ report, finalPs: ps() }, null, 1)));
