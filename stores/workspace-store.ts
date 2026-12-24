import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { DatabaseObjectRef } from "@/lib/database/adapters/database-adapter";
import { safeLocalStorage } from "@/lib/safe-storage";

export type BottomPanelTab = "results" | "output" | "services" | "plan" | "messages";
export type RightToolWindow =
  "structure" | "history" | "files" | "todo" | "terminal" | null;

export interface PropertiesDialogState {
  open: boolean;
  connectionId: string;
  object: DatabaseObjectRef | null;
}

export interface CreateObjectDialogState {
  open: boolean;
  kind: "database" | "schema" | "table";
  connectionId: string;
  database?: string;
  schema?: string;
}

export interface RenameObjectDialogState {
  open: boolean;
  kind: "datasource" | "database" | "schema" | "table" | "column";
  connectionId: string;
  database?: string;
  schema?: string;
  table?: string;
  oldName: string;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (() => void | Promise<void>) | null;
}

export interface ManageDatabasesDialogState {
  open: boolean;
  connectionId: string;
}

export interface DropDatabaseDialogState {
  open: boolean;
  connectionId: string;
  databaseName: string;
}

export interface ReconnectDialogState {
  open: boolean;
  connectionId: string;
}

export interface TableDesignerDialogState {
  open: boolean;
  connectionId: string;
  database: string;
  schema: string;
  tableName?: string;
}

export interface ImportDataDialogState {
  open: boolean;
  connectionId: string;
  database: string;
  schema: string;
  tableName: string;
  format: "csv" | "json";
}

export interface SchemaToolsDialogState {
  open: boolean;
  mode: "diagram" | "compare";
  connectionId: string;
  database: string;
  schema: string;
}

interface WorkspaceState {
  showExplorer: boolean;
  showResultsPanel: boolean;
  activeBottomTab: BottomPanelTab;
  rightToolWindow: RightToolWindow;
  explorerWidthPct: number;
  editorHeightPct: number;
  rightPanelWidthPct: number;
  commandPaletteOpen: boolean;
  searchEverywhereOpen: boolean;
  settingsDialogOpen: boolean;
  connectionDialogOpen: boolean;
  editingConnectionId: string | null;
  ddlDialogState: {
    open: boolean;
    title: string;
    ddl: string;
  };
  propertiesDialog: PropertiesDialogState;
  createObjectDialog: CreateObjectDialogState;
  renameObjectDialog: RenameObjectDialogState;
  confirmDialog: ConfirmDialogState;
  manageDatabasesDialog: ManageDatabasesDialogState;
  dropDatabaseDialog: DropDatabaseDialogState;
  reconnectDialog: ReconnectDialogState;
  tableDesignerDialog: TableDesignerDialogState;
  importDataDialog: ImportDataDialogState;
  schemaToolsDialog: SchemaToolsDialogState;

  setPanelLayout: (patch: {
    explorerWidthPct?: number;
    editorHeightPct?: number;
    rightPanelWidthPct?: number;
  }) => void;

  toggleExplorer: () => void;
  setShowExplorer: (show: boolean) => void;
  toggleResultsPanel: () => void;
  setShowResultsPanel: (show: boolean) => void;
  setActiveBottomTab: (tab: BottomPanelTab) => void;
  toggleRightToolWindow: (win: Exclude<RightToolWindow, null>) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setSearchEverywhereOpen: (open: boolean) => void;
  setSettingsDialogOpen: (open: boolean) => void;
  openConnectionDialog: (connectionId?: string | null) => void;
  closeConnectionDialog: () => void;
  openDdlDialog: (title: string, ddl: string) => void;
  closeDdlDialog: () => void;
  openPropertiesDialog: (connectionId: string, object: DatabaseObjectRef) => void;
  closePropertiesDialog: () => void;
  openCreateObjectDialog: (
    kind: "database" | "schema" | "table",
    connectionId: string,
    database?: string,
    schema?: string,
  ) => void;
  closeCreateObjectDialog: () => void;
  openRenameObjectDialog: (params: Omit<RenameObjectDialogState, "open">) => void;
  closeRenameObjectDialog: () => void;
  openConfirmDialog: (params: Omit<ConfirmDialogState, "open">) => void;
  closeConfirmDialog: () => void;
  openManageDatabasesDialog: (connectionId: string) => void;
  closeManageDatabasesDialog: () => void;
  openDropDatabaseDialog: (connectionId: string, databaseName: string) => void;
  closeDropDatabaseDialog: () => void;
  openReconnectDialog: (connectionId: string) => void;
  closeReconnectDialog: () => void;
  openTableDesigner: (params: Omit<TableDesignerDialogState, "open">) => void;
  closeTableDesigner: () => void;
  openImportDataDialog: (params: Omit<ImportDataDialogState, "open">) => void;
  closeImportDataDialog: () => void;
  openSchemaToolsDialog: (params: Omit<SchemaToolsDialogState, "open">) => void;
  closeSchemaToolsDialog: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      showExplorer: true,
      showResultsPanel: true,
      activeBottomTab: "results",
      rightToolWindow: null,
      explorerWidthPct: 20,
      editorHeightPct: 54,
      rightPanelWidthPct: 22,
      commandPaletteOpen: false,
      searchEverywhereOpen: false,
      settingsDialogOpen: false,
      connectionDialogOpen: false,
      editingConnectionId: null,
      ddlDialogState: { open: false, title: "", ddl: "" },
      propertiesDialog: { open: false, connectionId: "", object: null },
      createObjectDialog: { open: false, kind: "database", connectionId: "" },
      renameObjectDialog: {
        open: false,
        kind: "database",
        connectionId: "",
        oldName: "",
      },
      confirmDialog: {
        open: false,
        title: "",
        description: "",
        confirmLabel: "Confirm",
        destructive: false,
        onConfirm: null,
      },
      manageDatabasesDialog: { open: false, connectionId: "" },
      dropDatabaseDialog: { open: false, connectionId: "", databaseName: "" },
      reconnectDialog: { open: false, connectionId: "" },
      tableDesignerDialog: {
        open: false,
        connectionId: "",
        database: "",
        schema: "public",
      },
      importDataDialog: {
        open: false,
        connectionId: "",
        database: "",
        schema: "public",
        tableName: "",
        format: "csv",
      },
      schemaToolsDialog: {
        open: false,
        mode: "diagram",
        connectionId: "",
        database: "",
        schema: "public",
      },

      setPanelLayout: (patch) => set((s) => ({ ...s, ...patch })),

      toggleExplorer: () => set((s) => ({ showExplorer: !s.showExplorer })),
      setShowExplorer: (showExplorer) => set({ showExplorer }),
      toggleResultsPanel: () => set((s) => ({ showResultsPanel: !s.showResultsPanel })),
      setShowResultsPanel: (showResultsPanel) => set({ showResultsPanel }),
      setActiveBottomTab: (activeBottomTab) =>
        set({ activeBottomTab, showResultsPanel: true }),
      toggleRightToolWindow: (win) =>
        set((s) => ({
          rightToolWindow: s.rightToolWindow === win ? null : win,
        })),
      setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
      setSearchEverywhereOpen: (searchEverywhereOpen) => set({ searchEverywhereOpen }),
      setSettingsDialogOpen: (settingsDialogOpen) => set({ settingsDialogOpen }),
      openConnectionDialog: (connectionId = null) =>
        set({ connectionDialogOpen: true, editingConnectionId: connectionId }),
      closeConnectionDialog: () =>
        set({ connectionDialogOpen: false, editingConnectionId: null }),
      openDdlDialog: (title, ddl) => set({ ddlDialogState: { open: true, title, ddl } }),
      closeDdlDialog: () => set({ ddlDialogState: { open: false, title: "", ddl: "" } }),
      openPropertiesDialog: (connectionId, object) =>
        set({ propertiesDialog: { open: true, connectionId, object } }),
      closePropertiesDialog: () =>
        set({ propertiesDialog: { open: false, connectionId: "", object: null } }),
      openCreateObjectDialog: (kind, connectionId, database, schema) =>
        set({ createObjectDialog: { open: true, kind, connectionId, database, schema } }),
      closeCreateObjectDialog: () =>
        set({ createObjectDialog: { open: false, kind: "database", connectionId: "" } }),
      openRenameObjectDialog: (params) =>
        set({ renameObjectDialog: { open: true, ...params } }),
      closeRenameObjectDialog: () =>
        set({
          renameObjectDialog: {
            open: false,
            kind: "database",
            connectionId: "",
            oldName: "",
          },
        }),
      openConfirmDialog: (params) => set({ confirmDialog: { open: true, ...params } }),
      closeConfirmDialog: () =>
        set({
          confirmDialog: {
            open: false,
            title: "",
            description: "",
            confirmLabel: "Confirm",
            destructive: false,
            onConfirm: null,
          },
        }),
      openManageDatabasesDialog: (connectionId) =>
        set({ manageDatabasesDialog: { open: true, connectionId } }),
      closeManageDatabasesDialog: () =>
        set({ manageDatabasesDialog: { open: false, connectionId: "" } }),
      openDropDatabaseDialog: (connectionId, databaseName) =>
        set({ dropDatabaseDialog: { open: true, connectionId, databaseName } }),
      closeDropDatabaseDialog: () =>
        set({ dropDatabaseDialog: { open: false, connectionId: "", databaseName: "" } }),
      openReconnectDialog: (connectionId) =>
        set({ reconnectDialog: { open: true, connectionId } }),
      closeReconnectDialog: () =>
        set({ reconnectDialog: { open: false, connectionId: "" } }),
      openTableDesigner: (params) =>
        set({ tableDesignerDialog: { open: true, ...params } }),
      closeTableDesigner: () =>
        set({
          tableDesignerDialog: {
            open: false,
            connectionId: "",
            database: "",
            schema: "public",
          },
        }),
      openImportDataDialog: (params) =>
        set({ importDataDialog: { open: true, ...params } }),
      closeImportDataDialog: () =>
        set({
          importDataDialog: {
            open: false,
            connectionId: "",
            database: "",
            schema: "public",
            tableName: "",
            format: "csv",
          },
        }),
      openSchemaToolsDialog: (params) =>
        set({ schemaToolsDialog: { open: true, ...params } }),
      closeSchemaToolsDialog: () =>
        set({
          schemaToolsDialog: {
            open: false,
            mode: "diagram",
            connectionId: "",
            database: "",
            schema: "public",
          },
        }),
    }),
    {
      name: "datagrip-workspace",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        showExplorer: state.showExplorer,
        showResultsPanel: state.showResultsPanel,
        activeBottomTab: state.activeBottomTab,
        rightToolWindow: state.rightToolWindow,
        explorerWidthPct: state.explorerWidthPct,
        editorHeightPct: state.editorHeightPct,
        rightPanelWidthPct: state.rightPanelWidthPct,
      }),
      migrate: (persisted) => {
        if (!persisted || typeof persisted !== "object") {
          return {
            showExplorer: true,
            showResultsPanel: true,
            activeBottomTab: "results" as BottomPanelTab,
            rightToolWindow: null,
          };
        }
        return persisted as Partial<WorkspaceState>;
      },
    },
  ),
);
