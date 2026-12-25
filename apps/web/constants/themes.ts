export type AppTheme =
  | "dark"
  | "light"
  | "dracula"
  | "nord"
  | "one-dark"
  | "github-dark"
  | "github-light"
  | "monokai"
  | "solarized-dark"
  | "solarized-light";

export interface ThemeDefinition {
  id: AppTheme;
  label: string;
  isDark: boolean;
  cssVars: {
    background: string;
    foreground: string;
    card: string;
    popover: string;
    muted: string;
    mutedForeground: string;
    border: string;
    ideSurface: string;
    idePanel: string;
    ideHover: string;
    ideSelection: string;
    ideBorder: string;
    ideAccent: string;
  };
  monaco: {
    base: "vs-dark" | "vs";
    background: string;
    foreground: string;
    lineHighlight: string;
    selection: string;
    lineNumber: string;
    keyword: string;
    string: string;
    number: string;
    comment: string;
    type: string;
  };
}

export const APP_THEMES: Record<AppTheme, ThemeDefinition> = {
  dark: {
    id: "dark",
    label: "Dark (Default)",
    isDark: true,
    cssVars: {
      background: "#1e1f22",
      foreground: "#dfe1e5",
      card: "#2b2d30",
      popover: "#2b2d30",
      muted: "#2b2d30",
      mutedForeground: "#a3a8b2",
      border: "#393b40",
      ideSurface: "#1e1f22",
      idePanel: "#2b2d30",
      ideHover: "#393b40",
      ideSelection: "#2e436e",
      ideBorder: "#393b40",
      ideAccent: "#2563eb",
    },
    monaco: {
      base: "vs-dark",
      background: "#1E1F22",
      foreground: "#BCBEC4",
      lineHighlight: "#26282E",
      selection: "#214283",
      lineNumber: "#4B5059",
      keyword: "CF8E6D",
      string: "6AAB73",
      number: "2AACB8",
      comment: "9297A0",
      type: "C77DBB",
    },
  },
  light: {
    id: "light",
    label: "Light",
    isDark: false,
    cssVars: {
      background: "#ffffff",
      foreground: "#1e1f22",
      card: "#f7f8fa",
      popover: "#ffffff",
      muted: "#f2f3f5",
      mutedForeground: "#636775",
      border: "#dfe1e5",
      ideSurface: "#ffffff",
      idePanel: "#f7f8fa",
      ideHover: "#ebecf0",
      ideSelection: "#d4e2ff",
      ideBorder: "#dfe1e5",
      ideAccent: "#2563eb",
    },
    monaco: {
      base: "vs",
      background: "#FFFFFF",
      foreground: "#1E1F22",
      lineHighlight: "#F5F8FF",
      selection: "#D4E2FF",
      lineNumber: "#9DA3AE",
      keyword: "0033B3",
      string: "067D17",
      number: "1750EB",
      comment: "8C8C8C",
      type: "7A3E9D",
    },
  },
  dracula: {
    id: "dracula",
    label: "Dracula",
    isDark: true,
    cssVars: {
      background: "#282a36",
      foreground: "#f8f8f2",
      card: "#21222c",
      popover: "#21222c",
      muted: "#343746",
      mutedForeground: "#9aa8d6",
      border: "#44475a",
      ideSurface: "#282a36",
      idePanel: "#21222c",
      ideHover: "#343746",
      ideSelection: "#44475a",
      ideBorder: "#44475a",
      ideAccent: "#7c3aed",
    },
    monaco: {
      base: "vs-dark",
      background: "#282A36",
      foreground: "#F8F8F2",
      lineHighlight: "#313341",
      selection: "#44475A",
      lineNumber: "#6272A4",
      keyword: "FF79C6",
      string: "F1FA8C",
      number: "BD93F9",
      comment: "6272A4",
      type: "8BE9FD",
    },
  },
  nord: {
    id: "nord",
    label: "Nord",
    isDark: true,
    cssVars: {
      background: "#2e3440",
      foreground: "#eceff4",
      card: "#272c36",
      popover: "#2e3440",
      muted: "#3b4252",
      mutedForeground: "#a3bdd6",
      border: "#434c5e",
      ideSurface: "#2e3440",
      idePanel: "#272c36",
      ideHover: "#3b4252",
      ideSelection: "#434c5e",
      ideBorder: "#434c5e",
      ideAccent: "#2e6f88",
    },
    monaco: {
      base: "vs-dark",
      background: "#2E3440",
      foreground: "#D8DEE9",
      lineHighlight: "#3B4252",
      selection: "#434C5E",
      lineNumber: "#4C566A",
      keyword: "81A1C1",
      string: "A3BE8C",
      number: "B48EAD",
      comment: "616E88",
      type: "88C0D0",
    },
  },
  "one-dark": {
    id: "one-dark",
    label: "One Dark",
    isDark: true,
    cssVars: {
      background: "#282c34",
      foreground: "#abb2bf",
      card: "#21252b",
      popover: "#21252b",
      muted: "#2c313c",
      mutedForeground: "#9ca2ad",
      border: "#383e4a",
      ideSurface: "#282c34",
      idePanel: "#21252b",
      ideHover: "#2c313c",
      ideSelection: "#3e4451",
      ideBorder: "#383e4a",
      ideAccent: "#1e6fb8",
    },
    monaco: {
      base: "vs-dark",
      background: "#282C34",
      foreground: "#ABB2BF",
      lineHighlight: "#2C313C",
      selection: "#3E4451",
      lineNumber: "#4B5263",
      keyword: "C678DD",
      string: "98C379",
      number: "D19A66",
      comment: "5C6370",
      type: "E5C07B",
    },
  },
  "github-dark": {
    id: "github-dark",
    label: "GitHub Dark",
    isDark: true,
    cssVars: {
      background: "#0d1117",
      foreground: "#e6edf3",
      card: "#161b22",
      popover: "#161b22",
      muted: "#21262d",
      mutedForeground: "#8b949e",
      border: "#30363d",
      ideSurface: "#0d1117",
      idePanel: "#161b22",
      ideHover: "#21262d",
      ideSelection: "#1f3a5f",
      ideBorder: "#30363d",
      ideAccent: "#1f6feb",
    },
    monaco: {
      base: "vs-dark",
      background: "#0D1117",
      foreground: "#E6EDF3",
      lineHighlight: "#161B22",
      selection: "#1F3A5F",
      lineNumber: "#6E7681",
      keyword: "FF7B72",
      string: "A5D6FF",
      number: "79C0FF",
      comment: "8B949E",
      type: "FFA657",
    },
  },
  "github-light": {
    id: "github-light",
    label: "GitHub Light",
    isDark: false,
    cssVars: {
      background: "#ffffff",
      foreground: "#1f2328",
      card: "#f6f8fa",
      popover: "#ffffff",
      muted: "#eaeef2",
      mutedForeground: "#5d656e",
      border: "#d0d7de",
      ideSurface: "#ffffff",
      idePanel: "#f6f8fa",
      ideHover: "#eaeef2",
      ideSelection: "#ddf4ff",
      ideBorder: "#d0d7de",
      ideAccent: "#0969da",
    },
    monaco: {
      base: "vs",
      background: "#FFFFFF",
      foreground: "#1F2328",
      lineHighlight: "#F6F8FA",
      selection: "#DDF4FF",
      lineNumber: "#8C959F",
      keyword: "CF222E",
      string: "0A3069",
      number: "0550AE",
      comment: "6E7781",
      type: "953800",
    },
  },
  monokai: {
    id: "monokai",
    label: "Monokai",
    isDark: true,
    cssVars: {
      background: "#272822",
      foreground: "#f8f8f2",
      card: "#1e1f1c",
      popover: "#1e1f1c",
      muted: "#3e3d32",
      mutedForeground: "#a8a8a2",
      border: "#49483e",
      ideSurface: "#272822",
      idePanel: "#1e1f1c",
      ideHover: "#3e3d32",
      ideSelection: "#49483e",
      ideBorder: "#49483e",
      ideAccent: "#4a7c0f",
    },
    monaco: {
      base: "vs-dark",
      background: "#272822",
      foreground: "#F8F8F2",
      lineHighlight: "#3E3D32",
      selection: "#49483E",
      lineNumber: "#90908A",
      keyword: "F92672",
      string: "E6DB74",
      number: "AE81FF",
      comment: "75715E",
      type: "66D9EF",
    },
  },
  "solarized-dark": {
    id: "solarized-dark",
    label: "Solarized Dark",
    isDark: true,
    cssVars: {
      background: "#002b36",
      foreground: "#eee8d5",
      card: "#073642",
      popover: "#073642",
      muted: "#073642",
      mutedForeground: "#93a1a1",
      border: "#134754",
      ideSurface: "#002b36",
      idePanel: "#073642",
      ideHover: "#0e4351",
      ideSelection: "#145363",
      ideBorder: "#134754",
      ideAccent: "#1c6ea8",
    },
    monaco: {
      base: "vs-dark",
      background: "#002B36",
      foreground: "#839496",
      lineHighlight: "#073642",
      selection: "#145363",
      lineNumber: "#586E75",
      keyword: "859900",
      string: "2AA198",
      number: "D33682",
      comment: "586E75",
      type: "B58900",
    },
  },
  "solarized-light": {
    id: "solarized-light",
    label: "Solarized Light",
    isDark: false,
    cssVars: {
      background: "#fdf6e3",
      foreground: "#073642",
      card: "#eee8d5",
      popover: "#fdf6e3",
      muted: "#eee8d5",
      mutedForeground: "#4f656c",
      border: "#d8d1be",
      ideSurface: "#fdf6e3",
      idePanel: "#eee8d5",
      ideHover: "#e4dec9",
      ideSelection: "#cfe3e8",
      ideBorder: "#d8d1be",
      ideAccent: "#1c6ea8",
    },
    monaco: {
      base: "vs",
      background: "#FDF6E3",
      foreground: "#586E75",
      lineHighlight: "#EEE8D5",
      selection: "#CFE3E8",
      lineNumber: "#93A1A1",
      keyword: "859900",
      string: "2AA198",
      number: "D33682",
      comment: "93A1A1",
      type: "B58900",
    },
  },
};

export const THEME_LIST = Object.values(APP_THEMES);
