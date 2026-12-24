"use client";

import {
  Code2,
  Database,
  Layout,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  Settings,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { type AppTheme, THEME_LIST } from "@/constants/themes";
import { cn } from "@/lib/utils";
import {
  FONT_SIZE_OPTIONS,
  RESULT_PAGE_SIZE_OPTIONS,
  usePreferencesStore,
} from "@/stores/preferences-store";
import { useWorkspaceStore } from "@/stores/workspace-store";

type SettingsSection = "appearance" | "editor" | "database" | "workspace" | "general";

const SECTIONS: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette className="size-3.5" /> },
  { id: "editor", label: "Editor", icon: <Code2 className="size-3.5" /> },
  { id: "database", label: "Database", icon: <Database className="size-3.5" /> },
  { id: "workspace", label: "Workspace", icon: <Layout className="size-3.5" /> },
  { id: "general", label: "General", icon: <Settings className="size-3.5" /> },
];

export function SettingsDialog() {
  const { settingsDialogOpen, setSettingsDialogOpen } = useWorkspaceStore();
  const prefs = usePreferencesStore();
  const [section, setSection] = React.useState<SettingsSection>("appearance");

  return (
    <Dialog open={settingsDialogOpen} onOpenChange={setSettingsDialogOpen}>
      <DialogContent className="border-ide-border bg-ide-panel max-w-2xl overflow-hidden p-0 text-xs">
        <DialogHeader className="border-ide-border border-b px-4 py-2.5">
          <DialogTitle className="text-sm font-semibold">
            Settings / Preferences
          </DialogTitle>
        </DialogHeader>

        <div className="flex h-[420px]">
          {/* Left Navigation */}
          <nav className="border-ide-border bg-ide-panel w-44 shrink-0 border-r p-2">
            <div className="space-y-0.5">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-[3px] px-2.5 py-1.5 text-left text-xs transition-colors",
                    section === s.id
                      ? "bg-ide-selection text-foreground font-medium"
                      : "text-muted-foreground hover:bg-ide-hover hover:text-foreground",
                  )}
                >
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </nav>

          {/* Right Content */}
          <ScrollArea className="bg-ide-surface flex-1 p-4">
            {section === "appearance" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-foreground text-xs font-semibold">Theme</h3>
                  <p className="text-muted-foreground mb-2 text-[11px]">
                    Synchronizes IDE chrome and Monaco SQL syntax highlighting.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {THEME_LIST.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => prefs.setTheme(t.id as AppTheme)}
                        className={cn(
                          "flex items-center justify-between rounded-[3px] border px-2.5 py-1.5 text-left transition-colors",
                          prefs.theme === t.id
                            ? "border-ide-accent bg-ide-selection/40 text-foreground"
                            : "border-ide-border bg-ide-panel hover:bg-ide-hover",
                        )}
                      >
                        <span className="text-xs">{t.label}</span>
                        <span className="flex items-center gap-1">
                          <span
                            className="size-3 rounded-full border border-white/20"
                            style={{ backgroundColor: t.cssVars.background }}
                          />
                          <span
                            className="size-3 rounded-full border border-white/20"
                            style={{ backgroundColor: t.cssVars.ideAccent }}
                          />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-ide-border grid grid-cols-3 gap-3 border-t pt-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">UI Font Size</Label>
                    <Select
                      value={String(prefs.uiFontSize)}
                      onValueChange={(v) => v && prefs.setUiFontSize(Number(v))}
                    >
                      <SelectTrigger className="bg-ide-panel h-7 rounded-[3px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[11, 12, 13, 14, 15, 16].map((sz) => (
                          <SelectItem key={sz} value={String(sz)}>
                            {sz}px
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px]">Explorer Font Size</Label>
                    <Select
                      value={String(prefs.explorerFontSize)}
                      onValueChange={(v) => v && prefs.setExplorerFontSize(Number(v))}
                    >
                      <SelectTrigger className="bg-ide-panel h-7 rounded-[3px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[10, 11, 12, 13, 14, 15, 16].map((sz) => (
                          <SelectItem key={sz} value={String(sz)}>
                            {sz}px
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px]">Data Grid Font Size</Label>
                    <Select
                      value={String(prefs.gridFontSize)}
                      onValueChange={(v) => v && prefs.setGridFontSize(Number(v))}
                    >
                      <SelectTrigger className="bg-ide-panel h-7 rounded-[3px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[10, 11, 12, 13, 14, 15, 16].map((sz) => (
                          <SelectItem key={sz} value={String(sz)}>
                            {sz}px
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <SettingSwitch
                  label="Compact Mode"
                  description="Tighter spacing in toolbars and explorer tree rows."
                  checked={prefs.compactMode}
                  onCheckedChange={(v) => prefs.updatePreferences({ compactMode: v })}
                />
              </div>
            )}

            {section === "editor" && (
              <div className="space-y-4">
                <div>
                  <Label className="text-xs font-semibold">Editor Font Size</Label>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      onClick={prefs.decreaseEditorFontSize}
                      className="size-7 rounded-[3px]"
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <Select
                      value={String(prefs.editorFontSize)}
                      onValueChange={(v) => v && prefs.setEditorFontSize(Number(v))}
                    >
                      <SelectTrigger className="bg-ide-panel h-7 w-24 rounded-[3px] font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FONT_SIZE_OPTIONS.map((sz) => (
                          <SelectItem key={sz} value={String(sz)}>
                            {sz}px
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      onClick={prefs.increaseEditorFontSize}
                      className="size-7 rounded-[3px]"
                    >
                      <Plus className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={prefs.resetEditorFontSize}
                      className="ml-2 h-7 gap-1 rounded-[3px] text-xs"
                    >
                      <RotateCcw className="size-3" />
                      Reset to Default
                    </Button>
                  </div>
                </div>

                <div className="border-ide-border grid grid-cols-2 gap-3 border-t pt-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Font Family</Label>
                    <Input
                      value={prefs.editorFontFamily}
                      onChange={(e) =>
                        prefs.updatePreferences({ editorFontFamily: e.target.value })
                      }
                      className="bg-ide-panel h-7 rounded-[3px] font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Tab Size</Label>
                    <Select
                      value={String(prefs.tabSize)}
                      onValueChange={(v) =>
                        v && prefs.updatePreferences({ tabSize: Number(v) })
                      }
                    >
                      <SelectTrigger className="bg-ide-panel h-7 rounded-[3px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2">2 spaces</SelectItem>
                        <SelectItem value="4">4 spaces</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="border-ide-border space-y-2.5 border-t pt-3">
                  <SettingSwitch
                    label="Word Wrap"
                    description="Wrap long SQL lines in the editor."
                    checked={prefs.wordWrap === "on"}
                    onCheckedChange={(v) =>
                      prefs.updatePreferences({ wordWrap: v ? "on" : "off" })
                    }
                  />
                  <SettingSwitch
                    label="Minimap"
                    description="Show code overview minimap on the right."
                    checked={prefs.minimap}
                    onCheckedChange={(v) => prefs.updatePreferences({ minimap: v })}
                  />
                  <SettingSwitch
                    label="Line Numbers"
                    description="Display line numbers in the SQL gutter."
                    checked={prefs.lineNumbers === "on"}
                    onCheckedChange={(v) =>
                      prefs.updatePreferences({ lineNumbers: v ? "on" : "off" })
                    }
                  />
                  <SettingSwitch
                    label="Ctrl + Mouse Wheel Zoom"
                    description="Zoom SQL editor font size with Ctrl + scroll."
                    checked={prefs.mouseWheelZoom}
                    onCheckedChange={(v) =>
                      prefs.updatePreferences({ mouseWheelZoom: v })
                    }
                  />
                </div>
              </div>
            )}

            {section === "database" && (
              <div className="space-y-3">
                <SettingSwitch
                  label="Show Template Databases"
                  description="Include PostgreSQL template0/template1 in Manage Databases."
                  checked={prefs.showTemplatesByDefault}
                  onCheckedChange={(v) =>
                    prefs.updatePreferences({ showTemplatesByDefault: v })
                  }
                />
                <SettingSwitch
                  label="Lazy Auto Introspection"
                  description="Load schemas and tables automatically when expanding a database."
                  checked={prefs.autoIntrospection}
                  onCheckedChange={(v) =>
                    prefs.updatePreferences({ autoIntrospection: v })
                  }
                />
                <SettingSwitch
                  label="Confirm Before Drop"
                  description="Require typing database name before executing DROP DATABASE."
                  checked={prefs.confirmBeforeDrop}
                  onCheckedChange={(v) =>
                    prefs.updatePreferences({ confirmBeforeDrop: v })
                  }
                />
                <div className="border-ide-border grid grid-cols-2 gap-3 border-t pt-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Query Timeout (ms)</Label>
                    <Input
                      type="number"
                      value={prefs.queryTimeoutMs}
                      onChange={(e) =>
                        prefs.updatePreferences({
                          queryTimeoutMs: Number(e.target.value) || 15000,
                        })
                      }
                      className="bg-ide-panel h-7 w-40 rounded-[3px] font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Result Page Size</Label>
                    <Select
                      value={String(prefs.resultPageSize)}
                      onValueChange={(v) => v && prefs.setResultPageSize(Number(v))}
                    >
                      <SelectTrigger
                        className="bg-ide-panel h-7 rounded-[3px] text-xs"
                        aria-label="Result Page Size"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RESULT_PAGE_SIZE_OPTIONS.map((size) => (
                          <SelectItem key={size} value={String(size)}>
                            {size} rows
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-muted-foreground text-[10px]">
                      Server-side rows fetched per result page.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {section === "workspace" && (
              <div className="space-y-3">
                <SettingSwitch
                  label="Restore Previous Session"
                  description="Persist connections, selected databases, and panel state in localStorage."
                  checked={prefs.restoreSession}
                  onCheckedChange={(v) => prefs.updatePreferences({ restoreSession: v })}
                />
                <SettingSwitch
                  label="Restore Editor Tabs"
                  description="Keep open SQL console tabs and contents across browser reloads."
                  checked={prefs.restoreEditorTabs}
                  onCheckedChange={(v) =>
                    prefs.updatePreferences({ restoreEditorTabs: v })
                  }
                />
              </div>
            )}

            {section === "general" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-foreground mb-2 text-xs font-semibold">
                    Keyboard Shortcuts
                  </h3>
                  <div className="border-ide-border bg-ide-panel space-y-1 rounded-[3px] border p-2 font-mono text-[11px]">
                    <ShortcutRow label="Execute Query" shortcut="Ctrl + Enter" />
                    <ShortcutRow label="Format SQL" shortcut="Ctrl + Alt + L" />
                    <ShortcutRow label="Command Palette" shortcut="Ctrl + Shift + P" />
                    <ShortcutRow label="Search Everywhere" shortcut="Ctrl + Shift + A" />
                    <ShortcutRow label="New Query Console" shortcut="Ctrl + N" />
                    <ShortcutRow label="Save Console" shortcut="Ctrl + S" />
                  </div>
                </div>

                <div className="border-ide-border border-t pt-3">
                  <AlertDialog>
                    <AlertDialogTrigger
                      render={
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-7 rounded-[3px]"
                        />
                      }
                    >
                      <RotateCcw className="mr-1.5 size-3.5" />
                      Reset All Settings to Defaults
                    </AlertDialogTrigger>
                    <AlertDialogContent className="border-ide-border bg-ide-panel max-w-sm p-4 text-xs">
                      <AlertDialogHeader>
                        <AlertDialogTitle className="text-sm font-semibold">
                          Reset All Settings?
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-muted-foreground text-xs">
                          This resets theme, font sizes, and editor preferences back to
                          defaults. Your saved connections will not be removed.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel size="sm" className="h-7 rounded-[3px]">
                          Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            prefs.resetAllPreferences();
                            toast.success("Settings reset to defaults");
                          }}
                          className="h-7 rounded-[3px]"
                        >
                          Reset Settings
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            )}
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SettingSwitch({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-foreground text-xs font-medium">{label}</div>
        <div className="text-muted-foreground text-[11px]">{description}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function ShortcutRow({ label, shortcut }: { label: string; shortcut: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="bg-ide-surface text-foreground rounded-[2px] px-1.5 py-0.5">
        {shortcut}
      </span>
    </div>
  );
}
