/**
 * Oyuncunun adı, simülasyonun isim üreten parçalarına (lonca, gezginler, hikâyeler) buradan ulaşır.
 * Amaç: hiçbir NPC oyuncuyla aynı adı ya da soyadı taşımasın ("Gerrit Ashford" ile "Kaelen Ashford"
 * akrabalık ima eder ama hiçbir zaman açıklanmaz).
 */
let probe: () => string | undefined = () => undefined;

export function setPlayerNameProbe(fn: () => string | undefined) {
  probe = fn;
}

const norm = (s: string) => s.trim().toLocaleLowerCase('tr');

/** Ad ya da soyad oyuncununkiyle aynı mı */
export function sharesPlayerName(name: string): boolean {
  const pn = probe();
  if (!pn) return false;
  const p = pn.split(/\s+/).filter(Boolean).map(norm);
  const n = name.split(/\s+/).filter(Boolean).map(norm);
  if (!p.length || !n.length) return false;
  if (n[0] === p[0]) return true;
  return p.length > 1 && n.length > 1 && n[n.length - 1] === p[p.length - 1];
}
