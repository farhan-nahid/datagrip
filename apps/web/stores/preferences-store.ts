import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AppTheme } from "@/constants/themes";
import { safeLocalStorage } from "@/lib/safe-storage";

export const FONT_SIZE_OPTIONS = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24] as const;
export const RESULT_PAGE_SIZE_OPTIONS = [25, 50, 100, 250, 500] as const;

export interface PreferencesState {
  // Appearance
  theme: AppTheme;
  uiFontSize: number;
  explorerFontSize: number;
  gridFontSize: number;
  compactMode: boolean;

  // Editor
  editorFontSize: number;
  editorFontFamily: string;
  tabSize: number;
  wordWrap: "off" | "on";
  minimap: boolean;
  lineNumbers: "on" | "off";
  mouseWheelZoom: boolean;

  // Database
  showTemplatesByDefault: boolean;
  autoIntrospection: boolean;
  queryTimeoutMs: number;
  resultPageSize: number;
  confirmBeforeDrop: boolean;

  // Workspace
  restoreSession: boolean;
  restoreEditorTabs: boolean;

  // Actions
  setTheme: (theme: AppTheme) => void;
  setEditorFontSize: (size: number) => void;
  increaseEditorFontSize: () => void;
  decreaseEditorFontSize: () => void;
  resetEditorFontSize: () => void;
  setUiFontSize: (size: number) => void;
  setExplorerFontSize: (size: number) => void;
  setGridFontSize: (size: number) => void;
  setResultPageSize: (size: number) => void;
  updatePreferences: (patch: Partial<PreferencesState>) => void;
  resetAllPreferences: () => void;
}

const DEFAULT_PREFERENCES = {
  theme: "dark" as AppTheme,
  uiFontSize: 13,
  explorerFontSize: 12,
  gridFontSize: 12,
  compactMode: true,
  editorFontSize: 13,
  editorFontFamily: "JetBrains Mono, var(--font-mono), monospace",
  tabSize: 4,
  wordWrap: "off" as const,
  minimap: false,
  lineNumbers: "on" as const,
  mouseWheelZoom: true,
  showTemplatesByDefault: false,
  autoIntrospection: true,
  queryTimeoutMs: 15000,
  resultPageSize: 50,
  confirmBeforeDrop: true,
  restoreSession: true,
  restoreEditorTabs: true,
};

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_PREFERENCES,

      setTheme: (theme) => set({ theme }),

      setEditorFontSize: (size) =>
        set({ editorFontSize: Math.min(24, Math.max(10, size)) }),

      increaseEditorFontSize: () => {
        const cur = get().editorFontSize;
        const next = FONT_SIZE_OPTIONS.find((s) => s > cur) ?? 24;
        set({ editorFontSize: next });
      },

      decreaseEditorFontSize: () => {
        const cur = get().editorFontSize;
        const prev = [...FONT_SIZE_OPTIONS].reverse().find((s) => s < cur) ?? 10;
        set({ editorFontSize: prev });
      },

      resetEditorFontSize: () =>
        set({ editorFontSize: DEFAULT_PREFERENCES.editorFontSize }),

      setUiFontSize: (uiFontSize) =>
        set({ uiFontSize: Math.min(20, Math.max(10, uiFontSize)) }),

      setExplorerFontSize: (explorerFontSize) =>
        set({ explorerFontSize: Math.min(20, Math.max(10, explorerFontSize)) }),

      setGridFontSize: (gridFontSize) =>
        set({ gridFontSize: Math.min(20, Math.max(10, gridFontSize)) }),

      setResultPageSize: (resultPageSize) =>
        set({ resultPageSize: Math.min(500, Math.max(10, Math.round(resultPageSize))) }),

      updatePreferences: (patch) => set((state) => ({ ...state, ...patch })),

      resetAllPreferences: () => set({ ...DEFAULT_PREFERENCES }),
    }),
    {
      name: "datagrip-preferences",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      migrate: (persisted) => {
        if (!persisted || typeof persisted !== "object") {
          return DEFAULT_PREFERENCES;
        }
        return { ...DEFAULT_PREFERENCES, ...(persisted as Partial<PreferencesState>) };
      },
    },
  ),
);
