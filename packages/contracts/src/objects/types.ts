export type CreateObjectInput =
  | { kind: "database"; name: string; owner?: string }
  | { kind: "schema"; database: string; name: string }
  | {
      kind: "table";
      database: string;
      schema: string;
      name: string;
      columns?: {
        name: string;
        type: string;
        nullable: boolean;
        primaryKey?: boolean;
      }[];
    };

export interface RenameObjectInput {
  kind: "database" | "schema" | "table" | "column";
  database: string;
  schema?: string;
  table?: string;
  oldName: string;
  newName: string;
}

export interface DropObjectInput {
  kind: "database" | "schema" | "table" | "view" | "column";
  database: string;
  schema?: string;
  table?: string;
  name: string;
  cascade?: boolean;
}
