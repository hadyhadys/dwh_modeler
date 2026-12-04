import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type BottomTab = 'lint' | 'ddl';

interface PrefsState {
  bottomOpen: boolean;
  bottomTab: BottomTab;
  bottomHeight: number;
  ddlScope: 'all' | 'selected';
  showMinimap: boolean;
  setBottom: (open: boolean, tab?: BottomTab) => void;
  toggleBottom: (tab: BottomTab) => void;
  setBottomHeight: (h: number) => void;
  setDdlScope: (s: 'all' | 'selected') => void;
  toggleMinimap: () => void;
}

/** UI preferences, persisted to localStorage via zustand/persist. */
export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      bottomOpen: true,
      bottomTab: 'lint',
      bottomHeight: 280,
      ddlScope: 'all',
      showMinimap: true,
      setBottom: (open, tab) => set({ bottomOpen: open, ...(tab ? { bottomTab: tab } : {}) }),
      toggleBottom: (tab) => {
        const s = get();
        if (s.bottomOpen && s.bottomTab === tab) set({ bottomOpen: false });
        else set({ bottomOpen: true, bottomTab: tab });
      },
      setBottomHeight: (h) => set({ bottomHeight: Math.max(140, Math.min(h, 720)) }),
      setDdlScope: (ddlScope) => set({ ddlScope }),
      toggleMinimap: () => set({ showMinimap: !get().showMinimap }),
    }),
    { name: 'dwm:prefs:v1' },
  ),
);
