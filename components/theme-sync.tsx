"use client";

import * as React from "react";
import { APP_THEMES } from "@/constants/themes";
import { usePreferencesStore } from "@/stores/preferences-store";

export function ThemeSync() {
  const themeId = usePreferencesStore((s) => s.theme);
  const uiFontSize = usePreferencesStore((s) => s.uiFontSize);

  React.useEffect(() => {
    const def = APP_THEMES[themeId] ?? APP_THEMES.dark;
    const root = document.documentElement;

    if (def.isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    const v = def.cssVars;
    root.style.setProperty("--background", v.background);
    root.style.setProperty("--foreground", v.foreground);
    root.style.setProperty("--card", v.card);
    root.style.setProperty("--card-foreground", v.foreground);
    root.style.setProperty("--popover", v.popover);
    root.style.setProperty("--popover-foreground", v.foreground);
    root.style.setProperty("--muted", v.muted);
    root.style.setProperty("--muted-foreground", v.mutedForeground);
    root.style.setProperty("--border", v.border);
    root.style.setProperty("--input", v.border);
    root.style.setProperty("--sidebar", v.idePanel);
    root.style.setProperty("--sidebar-foreground", v.foreground);
    root.style.setProperty("--sidebar-border", v.ideBorder);
    root.style.setProperty("--sidebar-accent", v.ideSelection);
    root.style.setProperty("--accent", v.ideSelection);
    root.style.setProperty("--accent-foreground", v.foreground);
    root.style.setProperty("--primary", v.ideAccent);

    root.style.setProperty("--ide-surface", v.ideSurface);
    root.style.setProperty("--ide-panel", v.idePanel);
    root.style.setProperty("--ide-hover", v.ideHover);
    root.style.setProperty("--ide-selection", v.ideSelection);
    root.style.setProperty("--ide-border", v.ideBorder);
    root.style.setProperty("--ide-accent", v.ideAccent);
  }, [themeId]);

  React.useEffect(() => {
    document.documentElement.style.fontSize = `${uiFontSize}px`;
  }, [uiFontSize]);

  return null;
}
