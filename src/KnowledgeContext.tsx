import { createContext, useContext } from 'react';

/**
 * Arayüzün "oyuncu ne biliyor?" sorusunu sorduğu bağlam.
 * Varsayılan değer her şeyi gösterir; böylece bağlam dışında kalan bir bileşen bozulmaz.
 */
export interface KnowledgeView {
  /** Her şeyi göster (izleyici modu) */
  godMode: boolean;
  /** Bu kişiyle tanışıldı mı (portre ve ad görünür mü)? */
  knows: (personId: string) => boolean;
  /** Tanışmak (yalnızca oyuncu o yerleşimdeyken verilir) */
  meet?: (personId: string) => void;
  version: number;
}

export const KnowledgeContext = createContext<KnowledgeView>({
  godMode: true,
  knows: () => true,
  version: 0,
});

export function useKnowledge(): KnowledgeView {
  return useContext(KnowledgeContext);
}

export const UNKNOWN_PERSON = 'Tanımadığın biri';

const GOD_MODE_KEY = 'masarpg.herSeyiGoster';

export function loadGodMode(): boolean {
  try {
    return localStorage.getItem(GOD_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveGodMode(on: boolean) {
  try {
    localStorage.setItem(GOD_MODE_KEY, on ? '1' : '0');
  } catch {
    /* yok say */
  }
}
