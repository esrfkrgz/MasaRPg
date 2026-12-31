// Silah alma sahnesini gerçek anlatıcıyla yeniden dener. Çalıştırma: npx tsx scripts/esya-sahne-testi.ts <otomatik kayıt> [kaç kez]
import { readFileSync } from 'node:fs';
const realFetch = globalThis.fetch;
globalThis.fetch = ((u: string, o: RequestInit) => realFetch(String(u).replace(/^\/ollama/, 'http://127.0.0.1:11434'), o)) as typeof fetch;
const { buildPlayerBrief } = await import('../src/narrator/worldBrief');
const { runNarratorTurn } = await import('../src/narrator/narrator');
const { auditNarration, avoidNote, stripSentences, trimStartNarration } = await import('../src/narrator/narrationGuard');
const { plainNarration, dropCloser, inventedItems } = await import('../src/narrator/plain');

const revive = (_: string, v: { __t?: string; v?: never[] }) => (v?.__t === 'Set' ? new Set(v.v) : v?.__t === 'Map' ? new Map(v.v) : v);
const d = JSON.parse(readFileSync(process.argv[2], 'utf8').split('\n')[1], revive as never);
const history = d.session.history.slice(0, -2);
const input: string = d.session.history.at(-2).content.replace(' ve oyuncuya ne yapacağını sor', '');
const notes = [...input.matchAll(/^- (.*)$/gm)].map((m) => m[1]);
const gained: string[] = d.character.inventory;
const recent = d.session.log.filter((l: { kind: string }) => l.kind === 'narrator').slice(0, -1).map((l: { text: string }) => l.text);
// Arazi haritası tarayıcıda kurulur; burada boş, sahnenin geri kalanı kayıttaki gibi
const brief = buildPlayerBrief({ k: d.knowledge, economy: d.economy, env: { cells: new Map() } as never, zones: [], character: d.character, minutes: d.minutes, encounter: null });
const settings = { provider: 'ollama', think: 'dusuk', creativity: 'sadik' } as never;
const move = plainNarration({ userText: '', notes, gained, present: false });

for (let i = 0; i < Number(process.argv[3] ?? 3); i++) {
  const t = await runNarratorTurn('gemma4-heretic:12b', settings, history, brief, input, undefined, '', undefined, [avoidNote(recent)], null, move && { ...move, max: null });
  // Kesin sınır burada ayrıca uygulanır: modelin kendi yazdığı da görülsün
  const full = t.narration;
  const capped = move?.max ? trimStartNarration(full, move.max) : full;
  const issues = auditNarration(capped, recent, { playerActed: false, hasDice: false, hasAction: false, engineText: notes.join('\n'), invented: inventedItems(capped, `${brief}\n${input}`, gained, []) });
  const shown = dropCloser(stripSentences(capped, issues.flatMap((x) => x.sentences ?? [])), input);
  console.log(`\n#${i + 1} (${(t.durationMs / 1000).toFixed(1)} sn)\nMODEL: ${full}\nEKRAN: ${shown}\nSORUN: ${issues.map((x) => x.kind).join(', ') || 'yok'}`);
}
