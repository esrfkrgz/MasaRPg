import { useSyncExternalStore } from 'react';
import type { DiceRequest } from './dice';
import type { HistoryItem } from './narrator';
import type { SceneMark } from './sceneChange';

/**
 * Anlatıcı oturumu: ekrandaki kayıt, modele giden geçmiş ve motorun biriktirdiği notlar.
 * Bileşen kapanıp açılsa da (şehir ekranı vb.) kaybolmasın diye modül düzeyinde tutulur.
 */

export type LogKind = 'player' | 'narrator' | 'dice' | 'time' | 'engine' | 'error';

export interface LogEntry {
  id: number;
  kind: LogKind;
  text: string;
  thinking?: string;
  meta?: string;
  success?: boolean;
}

interface SessionState {
  log: LogEntry[];
  history: HistoryItem[];
  /** Bir sonraki anlatıcı çağrısına eklenecek motor notları (haritada yürüyüş vb.) */
  pendingNotes: string[];
  pendingDice: DiceRequest | null;
  /** Anlatıcının son sunduğu seçenekler */
  options: string[];
  /** Açılış sahnesi istendi mi */
  started: boolean;
  busy: boolean;
  /** Eski turların özeti (modele sistem mesajı olarak gider) */
  summary: string;
  /** Akışla gelen, henüz bitmemiş anlatı */
  streaming: string;
  /** Denetçi anlatıyı yeniden istiyor: ilk metin ekranda kalır, üstünde "düzeltiliyor" yazar */
  fixing: boolean;
  /** Arka planda geçmiş özetleniyor */
  summarizing: boolean;
  /** Oyuncu yazmadan anlatıcının konuşması istendi (yürüyüş bitti, uyandın, arama sonucu) */
  autoPending: boolean;
  /** Son anlatımdaki sahne: yolda yalnızca değişen anlatılsın diye */
  scene: SceneMark | null;
  /** Daha önce anlatılmış yerler (ilk gelişte uzunca betimlenir) */
  seenSpots: string[];
  version: number;
}

/** Kayda giren kısım (meşgul ve bekleyen otomatik anlatım hariç) */
export interface SessionSnapshot {
  log: LogEntry[];
  history: HistoryItem[];
  pendingNotes: string[];
  pendingDice: DiceRequest | null;
  options: string[];
  started: boolean;
  summary?: string;
  scene?: SceneMark | null;
  seenSpots?: string[];
}

let seq = 1;
const state: SessionState = { log: [], history: [], pendingNotes: [], pendingDice: null, options: [], started: false, busy: false, summary: '', streaming: '', fixing: false, summarizing: false, autoPending: false, scene: null, seenSpots: [], version: 0 };
const listeners = new Set<() => void>();

function emit() {
  state.version++;
  listeners.forEach((l) => l());
}

export const narratorSession = {
  get: () => state,
  addLog(kind: LogKind, text: string, extra: Partial<Omit<LogEntry, 'id' | 'kind' | 'text'>> = {}) {
    state.log.push({ id: seq++, kind, text, ...extra });
    if (state.log.length > 300) state.log.splice(0, state.log.length - 300);
    emit();
  },
  /** Motorun olduğu bir şey: kayda yazılır ve bir sonraki anlatıcı çağrısına eklenir. */
  engineNote(text: string, show = true) {
    state.pendingNotes.push(text);
    // Eylem adları ve kimlikler yalnızca anlatıcı içindir
    if (show) this.addLog('engine', text.replace(/\s*\([^()]*("konus"|kisi: )[^()]*\)/g, ''));
    else emit();
  },
  takeNotes(): string[] {
    const n = state.pendingNotes;
    state.pendingNotes = [];
    return n;
  },
  pushHistory(user: string, assistant: string) {
    state.history.push({ role: 'user', content: user }, { role: 'assistant', content: assistant });
    // Özetleme eskileri katlar; bu yalnızca bir güvenlik sınırı
    if (state.history.length > 80) state.history.splice(0, state.history.length - 80);
  },
  setOptions(o: string[]) {
    state.options = o;
    emit();
  },
  /** Bu sahne anlatıldı */
  markScene(m: SceneMark) {
    state.scene = m;
    if (m.spot && !state.seenSpots.includes(m.spot.key)) state.seenSpots.push(m.spot.key);
  },
  markStarted() {
    state.started = true;
  },
  setDice(d: DiceRequest | null) {
    state.pendingDice = d;
    emit();
  },
  /** Bekleyen notları anlatıcıya kendiliğinden anlattır */
  requestNarration() {
    state.autoPending = true;
    emit();
  },
  takeAuto(): boolean {
    const a = state.autoPending;
    state.autoPending = false;
    return a;
  },
  snapshot(): SessionSnapshot {
    return {
      log: state.log.slice(),
      history: state.history.slice(),
      pendingNotes: state.pendingNotes.slice(),
      pendingDice: state.pendingDice,
      options: state.options.slice(),
      started: state.started,
      summary: state.summary,
      scene: state.scene,
      seenSpots: state.seenSpots.slice(),
    };
  },
  restore(s: SessionSnapshot) {
    state.log = s.log.slice();
    state.history = s.history.slice();
    state.pendingNotes = s.pendingNotes.slice();
    state.pendingDice = s.pendingDice;
    state.options = s.options.slice();
    state.started = s.started;
    state.summary = s.summary ?? '';
    state.scene = s.scene ?? null;
    state.seenSpots = s.seenSpots?.slice() ?? [];
    state.streaming = '';
    state.summarizing = false;
    state.busy = false;
    state.autoPending = false;
    seq = Math.max(seq, ...state.log.map((l) => l.id + 1));
    emit();
  },
  setStreaming(t: string, fixing = false) {
    state.streaming = t;
    state.fixing = fixing;
    emit();
  },
  setSummarizing(b: boolean) {
    state.summarizing = b;
    emit();
  },
  /** En eski `n` geçmiş mesajını özetle değiştir */
  foldHistory(n: number, summary: string) {
    state.history.splice(0, n);
    state.summary = summary;
    emit();
  },
  setBusy(b: boolean) {
    state.busy = b;
    emit();
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** React dışından değişiklikleri dinlemek için (otomatik kayıt) */
export function onSessionChange(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useNarratorSession(): number {
  return useSyncExternalStore(subscribe, () => state.version);
}
