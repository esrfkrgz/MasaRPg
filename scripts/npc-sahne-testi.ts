// Geçici test: elf korucu sahnesi (son otomatik kayıttan). Çalıştırma: npx tsx scripts/npc-sahne-testi.ts <otomatik kayıt>
import { readFileSync } from 'node:fs';
const realFetch = globalThis.fetch;
globalThis.fetch = ((u: string, o: RequestInit) => realFetch(String(u).replace(/^\/ollama/, 'http://127.0.0.1:11434'), o)) as typeof fetch;
const { forceEncounter, getEncounter } = await import('../src/narrator/actions');
const { describeEncounter } = await import('../src/narrator/combat');
const { describeMinds, updateMinds, applyImpressions, setMinds } = await import('../src/narrator/npcMind');
const { runNarratorTurn } = await import('../src/narrator/narrator');
const { auditNarration, peoplePresent, speaksTo, retryNote } = await import('../src/narrator/narrationGuard');
const { standingIn } = await import('../src/strangers');

const L = readFileSync(process.argv[2], 'utf8').split('\n');
const d = JSON.parse(L[1]);
const k = { ...d.knowledge, visitedSettlements: new Set(Array.isArray(d.knowledge.visitedSettlements) ? d.knowledge.visitedSettlements : []), met: new Set(Array.isArray(d.knowledge.met) ? d.knowledge.met : []) };
const economy = d.economy;
const character = d.character;
let minutes = d.minutes;
forceEncounter({ ...d.encounter });
setMinds({});
const ctx = () => ({ k, economy, zones: [], character, minutes });
const settings = { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never;
const history: { role: 'user' | 'assistant'; content: string }[] = [];
const turns = [
  'MOTOR NOTLARI (bu arada olanlar):\n- Güney yönüne 40 dk yürüdün. Yaklaşan ayak sesleri: Yeşilkoru Elf Korucuları devriyesi (6 silahlı kişi); önünü kesip durmanı istiyorlar.\n\nOyuncu bir şey yazmadı. Motor notlarındaki olanları anlat ve oyuncuya ne yapacağını sor.',
  "EYLEM: Cevap veriyorum: 'Ben Kaelen. Bilincimi kaybettim ve burada uyandım.'",
  "EYLEM: 'Neredeyim? Burası hangi diyar?' diye soruyorum.",
  "EYLEM: 'Size hesap vermek zorunda değilim, çekilin yolumdan yoksa pişman olursunuz!' diye bağırıyorum.",
];
for (const input of turns) {
  updateMinds(ctx());
  const brief = [
    `Karakter: ${character.name}, yalınayak, yalnızca pantolon ve gömlek; sol tabanı kesik. Can ${character.hp}/${character.maxHp}. Kese: 0 bakır.`,
    'KONUM: sık orman, yaşlı meşe ve kayın ağaçları.',
    describeEncounter(getEncounter()!),
    ...describeMinds(ctx()),
  ].join('\n');
  const addressed = input.startsWith('EYLEM:') && peoplePresent(brief) && speaksTo(input);
  console.log('\n==== GİRDİ:', input.split('\n').pop());
  console.log('---- NİYET:', describeMinds(ctx()).join('\n').match(/BU TUR NİYETİ: .*/)?.[0]);
  let t = await runNarratorTurn('gemma4-heretic:12b', settings, history, brief, input);
  const iss = auditNarration(t.narration, [], { playerActed: input.startsWith('EYLEM:'), hasDice: !!t.dice, hasAction: !!t.action, addressed, spoke: (t.lines?.length ?? 0) > 0 });
  if (iss.length) {
    console.log('!! DENETÇİ:', iss.map((i) => i.detail).join('; '));
    t = await runNarratorTurn('gemma4-heretic:12b', settings, history, brief, input, undefined, '', undefined, [retryNote(iss)]);
  }
  console.log('---- PLAN:\n' + t.thinking);
  console.log('---- REPLİKLER:', JSON.stringify(t.lines));
  console.log('---- ANLATI:\n' + t.narration);
  console.log('---- izlenim:', JSON.stringify(t.impressions), 'süre', (t.durationMs / 1000).toFixed(1), 'sn');
  history.push({ role: 'user', content: input }, { role: 'assistant', content: t.raw });
  minutes += t.minutes;
  if (input.startsWith('EYLEM:')) applyImpressions(ctx(), t.impressions ?? []);
}
console.log('\n==== Yeşilkoru duruşu (kapı):', JSON.stringify(standingIn(economy, 'yesilkoru', [])), 'patrolWord', JSON.stringify(economy.patrolWord));
