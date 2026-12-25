import type { StateStorage } from "zustand/middleware";

/**
 * SSR-safe localStorage wrapper for Zustand persist middleware.
 * Avoids touching Node.js's experimental global `localStorage` during SSR.
 */
export const safeLocalStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(name);
  },
  setItem: (name: string, value: string): void => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(name, value);
    }
  },
  removeItem: (name: string): void => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(name);
    }
  },
};
