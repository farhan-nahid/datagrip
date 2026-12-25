"use client";

import type { DatabaseEngine } from "@datagrip/contracts";
import {
  Braces,
  Columns3,
  Database,
  Eye,
  FileCode2,
  Folder,
  FolderOpen,
  FunctionSquare,
  Hash,
  KeyRound,
  Link2,
  PlayCircle,
  Server,
  Table2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export function EngineIcon({
  engine,
  className,
}: {
  engine: DatabaseEngine;
  className?: string;
}) {
  const colorMap: Record<DatabaseEngine, string> = {
    postgresql: "text-[#4E8AE0]",
    mysql: "text-[#E09B3D]",
    mariadb: "text-[#C4823E]",
    sqlite: "text-[#57965C]",
    mssql: "text-[#E05C5C]",
    mongodb: "text-[#4EA85B]",
  };

  return <Database className={cn("size-3.5 shrink-0", colorMap[engine], className)} />;
}

export function DbObjectIcon({
  kind,
  open,
  className,
}: {
  kind:
    | "server"
    | "database"
    | "schema"
    | "folder"
    | "table"
    | "view"
    | "function"
    | "procedure"
    | "sequence"
    | "type"
    | "extension"
    | "pk"
    | "fk"
    | "column";
  open?: boolean;
  className?: string;
}) {
  switch (kind) {
    case "server":
      return <Server className={cn("size-3.5 shrink-0 text-[#4E8AE0]", className)} />;
    case "database":
      return <Database className={cn("size-3.5 shrink-0 text-[#57965C]", className)} />;
    case "schema":
      return <Braces className={cn("size-3.5 shrink-0 text-[#C792EA]", className)} />;
    case "folder":
      return open ? (
        <FolderOpen className={cn("size-3.5 shrink-0 text-[#868A91]", className)} />
      ) : (
        <Folder className={cn("size-3.5 shrink-0 text-[#868A91]", className)} />
      );
    case "table":
      return <Table2 className={cn("size-3.5 shrink-0 text-[#6897BB]", className)} />;
    case "view":
      return <Eye className={cn("size-3.5 shrink-0 text-[#B3AE60]", className)} />;
    case "function":
      return (
        <FunctionSquare className={cn("size-3.5 shrink-0 text-[#CC7832]", className)} />
      );
    case "procedure":
      return <PlayCircle className={cn("size-3.5 shrink-0 text-[#CC7832]", className)} />;
    case "sequence":
      return <Hash className={cn("size-3.5 shrink-0 text-[#9876AA]", className)} />;
    case "type":
      return <FileCode2 className={cn("size-3.5 shrink-0 text-[#A9B7C6]", className)} />;
    case "extension":
      return <Braces className={cn("size-3.5 shrink-0 text-[#57965C]", className)} />;
    case "pk":
      return <KeyRound className={cn("size-3 shrink-0 text-[#E0A84C]", className)} />;
    case "fk":
      return <Link2 className={cn("size-3 shrink-0 text-[#4E8AE0]", className)} />;
    case "column":
      return <Columns3 className={cn("size-3 shrink-0 text-[#868A91]", className)} />;
  }
}
