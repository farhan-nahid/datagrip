"use client";

import type { OnMount } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import dynamic from "next/dynamic";
import * as React from "react";
import { toast } from "sonner";
import { EditorTabs } from "@/components/sql-editor/editor-tabs";
import { EditorToolbar } from "@/components/sql-editor/editor-toolbar";
import { APP_THEMES, THEME_LIST } from "@/constants/themes";
import { useConnectionStore } from "@/stores/connection-store";
import { useEditorStore } from "@/stores/editor-store";
import { usePreferencesStore } from "@/stores/preferences-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="bg-ide-surface text-muted-foreground flex h-full w-full items-center justify-center font-mono text-xs">
      Initializing SQL Editor...
    </div>
  ),
});

const SQL_KEYWORDS = [
  "SELECT",
  "FROM",
  "WHERE",
  "JOIN",
  "LEFT JOIN",
  "INNER JOIN",
  "ON",
  "GROUP BY",
  "ORDER BY",
  "HAVING",
  "LIMIT",
  "OFFSET",
  "INSERT INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE FROM",
  "CREATE TABLE",
  "ALTER TABLE",
  "DROP TABLE",
  "TRUNCATE TABLE",
  "EXPLAIN",
  "EXPLAIN ANALYZE",
  "DISTINCT",
  "AS",
  "AND",
  "OR",
  "NOT",
  "NULL",
  "IS NULL",
  "IS NOT NULL",
  "COUNT",
  "SUM",
  "AVG",
  "COALESCE",
];

export function SqlEditorWorkspace() {
  const prefs = usePreferencesStore();
  const editorRef = React.useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = React.useRef<typeof Monaco | null>(null);
  const completionDisposableRef = React.useRef<Monaco.IDisposable | null>(null);

  const {
    tabs,
    activeTabId,
    updateTabContent,
    updateCursorPosition,
    runQuery,
    saveActiveTab,
    formatActiveTab,
  } = useEditorStore();
  const { setActiveBottomTab } = useWorkspaceStore();

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const executeSelectionOrAll = React.useCallback(() => {
    const editor = editorRef.current;
    if (!editor) {
      runQuery();
      setActiveBottomTab("results");
      return;
    }
    const selection = editor.getSelection();
    const model = editor.getModel();
    if (selection && model && !selection.isEmpty()) {
      const selectedText = model.getValueInRange(selection);
      runQuery(selectedText);
    } else {
      runQuery(model?.getValue());
    }
    setActiveBottomTab("results");
  }, [runQuery, setActiveBottomTab]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Define all 10 built-in Monaco themes
    for (const themeDef of THEME_LIST) {
      monaco.editor.defineTheme(`datagrip-${themeDef.id}`, {
        base: themeDef.monaco.base,
        inherit: true,
        rules: [
          { token: "keyword", foreground: themeDef.monaco.keyword, fontStyle: "bold" },
          { token: "operator.sql", foreground: themeDef.monaco.keyword },
          { token: "string.sql", foreground: themeDef.monaco.string },
          { token: "number", foreground: themeDef.monaco.number },
          { token: "comment", foreground: themeDef.monaco.comment, fontStyle: "italic" },
          { token: "predefined.sql", foreground: themeDef.monaco.type },
          {
            token: "identifier",
            foreground: themeDef.monaco.foreground.replace("#", ""),
          },
        ],
        colors: {
          "editor.background": themeDef.monaco.background,
          "editor.foreground": themeDef.monaco.foreground,
          "editor.lineHighlightBackground": themeDef.monaco.lineHighlight,
          "editor.selectionBackground": themeDef.monaco.selection,
          "editorLineNumber.foreground": themeDef.monaco.lineNumber,
          "editorGutter.background": themeDef.monaco.background,
        },
      });
    }

    const activeThemeKey = APP_THEMES[prefs.theme]
      ? `datagrip-${prefs.theme}`
      : "datagrip-dark";
    monaco.editor.setTheme(activeThemeKey);

    // Register SQL IntelliSense (tables, columns, keywords)
    completionDisposableRef.current?.dispose();
    completionDisposableRef.current = monaco.languages.registerCompletionItemProvider(
      "sql",
      {
        provideCompletionItems: (
          model: Monaco.editor.ITextModel,
          position: Monaco.Position,
        ) => {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };

          const suggestions: Monaco.languages.CompletionItem[] = [];
          const connState = useConnectionStore.getState();
          const activeConn = connState.connections.find(
            (c) => c.id === connState.activeConnectionId,
          );

          for (const kw of SQL_KEYWORDS) {
            suggestions.push({
              label: kw,
              kind: monaco.languages.CompletionItemKind.Keyword,
              insertText: kw,
              range,
            });
          }

          if (activeConn) {
            for (const db of activeConn.databases) {
              for (const sch of db.schemas) {
                for (const tbl of sch.tables) {
                  suggestions.push({
                    label: `${sch.name}.${tbl.name}`,
                    kind: monaco.languages.CompletionItemKind.Struct,
                    detail: `Table (${tbl.columns.length} cols)`,
                    insertText: `${sch.name}.${tbl.name}`,
                    range,
                  });
                  suggestions.push({
                    label: tbl.name,
                    kind: monaco.languages.CompletionItemKind.Class,
                    detail: `${sch.name}.${tbl.name}`,
                    insertText: tbl.name,
                    range,
                  });
                  for (const col of tbl.columns) {
                    suggestions.push({
                      label: col.name,
                      kind: monaco.languages.CompletionItemKind.Field,
                      detail: `${tbl.name}.${col.name} (${col.dataType})`,
                      insertText: col.name,
                      range,
                    });
                  }
                }
              }
            }
          }

          return { suggestions };
        },
      },
    );

    // Keyboard shortcuts inside Monaco
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      executeSelectionOrAll();
    });
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => {
        runQuery(editor.getValue());
        setActiveBottomTab("results");
      },
    );
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyL,
      () => {
        formatActiveTab();
        toast.success("SQL formatted");
      },
    );
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      saveActiveTab();
      toast.success("Console saved");
    });

    editor.onDidChangeCursorPosition((e) => {
      const currentId = useEditorStore.getState().activeTabId;
      updateCursorPosition(currentId, e.position.lineNumber, e.position.column);
    });
  };

  React.useEffect(() => {
    if (monacoRef.current) {
      const key = APP_THEMES[prefs.theme] ? `datagrip-${prefs.theme}` : "datagrip-dark";
      monacoRef.current.editor.setTheme(key);
    }
  }, [prefs.theme]);

  React.useEffect(() => {
    return () => {
      completionDisposableRef.current?.dispose();
    };
  }, []);

  return (
    <div className="bg-ide-surface flex h-full w-full flex-col">
      <EditorTabs />
      <EditorToolbar onExecuteSelected={executeSelectionOrAll} />
      <div className="relative min-h-0 flex-1">
        <MonacoEditor
          path={activeTab?.id}
          language="sql"
          value={activeTab?.content ?? ""}
          theme={`datagrip-${prefs.theme}`}
          onMount={handleMount}
          onChange={(val) => {
            if (activeTab && val !== undefined) {
              updateTabContent(activeTab.id, val);
            }
          }}
          options={{
            minimap: { enabled: prefs.minimap },
            fontSize: prefs.editorFontSize,
            lineHeight: Math.round(prefs.editorFontSize * 1.55),
            fontFamily: prefs.editorFontFamily,
            fontLigatures: true,
            tabSize: prefs.tabSize,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            folding: true,
            renderLineHighlight: "all",
            padding: { top: 8, bottom: 8 },
            suggestOnTriggerCharacters: true,
            quickSuggestions: true,
            wordWrap: prefs.wordWrap,
            lineNumbers: prefs.lineNumbers,
            mouseWheelZoom: prefs.mouseWheelZoom,
          }}
        />
      </div>
    </div>
  );
}
