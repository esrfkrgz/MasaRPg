import { useCallback, useState } from 'react';

/**
 * Yan paneldeki katlanır kutuların açık/kapalı hâli (Parti, Hareket, Beceriler, Dünya Olayları).
 * localStorage `masarpg.panelAcik` içinde saklanır; böylece yeniden yüklemede ve kayıt açılışında korunur.
 */
const KEY = 'masarpg.panelAcik';

function readAll(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function usePanelOpen(id: string, defaultOpen: boolean): [boolean, (next: boolean | ((v: boolean) => boolean)) => void] {
  const [open, setOpenState] = useState<boolean>(() => {
    const v = readAll()[id];
    return typeof v === 'boolean' ? v : defaultOpen;
  });
  const setOpen = useCallback(
    (next: boolean | ((v: boolean) => boolean)) => {
      setOpenState((prev) => {
        const val = typeof next === 'function' ? next(prev) : next;
        try {
          localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [id]: val }));
        } catch {
          /* depolama kapalıysa yalnızca bu oturumda kalır */
        }
        return val;
      });
    },
    [id]
  );
  return [open, setOpen];
}
