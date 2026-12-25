import type { SelectedTreeNode } from "@datagrip/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeLocalStorage } from "@/lib/safe-storage";

interface ExplorerState {
  expandedIds: Record<string, boolean>;
  selectedNode: SelectedTreeNode | null;
  searchQuery: string;
  lastSyncedAt: string;

  toggleNode: (id: string) => void;
  setExpanded: (id: string, expanded: boolean) => void;
  expandAllDefaults: () => void;
  collapseAll: () => void;
  setSelectedNode: (node: SelectedTreeNode | null) => void;
  setSearchQuery: (q: string) => void;
  markSynced: () => void;
}

export const useExplorerStore = create<ExplorerState>()(
  persist(
    (set) => ({
      expandedIds: {},
      selectedNode: null,
      searchQuery: "",
      lastSyncedAt: "Never",

      toggleNode: (id) =>
        set((state) => ({
          expandedIds: {
            ...state.expandedIds,
            [id]: !state.expandedIds[id],
          },
        })),

      setExpanded: (id, expanded) =>
        set((state) => ({
          expandedIds: {
            ...state.expandedIds,
            [id]: expanded,
          },
        })),

      expandAllDefaults: () => set({ expandedIds: {} }),

      collapseAll: () => set({ expandedIds: {} }),

      setSelectedNode: (node) => set({ selectedNode: node }),

      setSearchQuery: (searchQuery) => set({ searchQuery }),

      markSynced: () => set({ lastSyncedAt: new Date().toLocaleTimeString() }),
    }),
    {
      name: "datagrip-explorer",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        expandedIds: state.expandedIds,
        selectedNode: state.selectedNode,
        searchQuery: state.searchQuery,
      }),
      migrate: (persisted) => {
        if (!persisted || typeof persisted !== "object") {
          return { expandedIds: {}, selectedNode: null, searchQuery: "" };
        }
        return persisted as Partial<ExplorerState>;
      },
    },
  ),
);
