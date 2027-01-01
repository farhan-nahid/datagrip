import type { EditorTab } from "@datagrip/contracts";

export const DEFAULT_CONSOLE_SQL = `-- DataGrip SQL Console
-- Connect a PostgreSQL or MySQL data source to execute queries.
-- Shortcuts: Ctrl+Enter (Run) | Ctrl+Alt+L (Format) | Ctrl+Shift+P (Commands)
`;

export const INITIAL_TABS: EditorTab[] = [
  {
    id: "tab-console-1",
    title: "console.sql",
    type: "console",
    connectionId: "",
    database: "",
    schema: "public",
    content: DEFAULT_CONSOLE_SQL,
    isDirty: false,
    cursorLine: 1,
    cursorColumn: 1,
  },
];
