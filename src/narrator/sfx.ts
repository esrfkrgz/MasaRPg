/** Ses efektini biraz gecikmeyle çalar; tarayıcı dışında (başsız test, sunucu) sessizce atlar. */
export function sfxLater(fn: () => void, ms: number): void {
  if (typeof window === 'undefined') return;
  window.setTimeout(fn, ms);
}
