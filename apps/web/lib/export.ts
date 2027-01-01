import type { QueryResult, RowRecord } from "@datagrip/contracts";

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(result: QueryResult): string {
  const headers = result.columns.map((c) => escapeCsvCell(c.name)).join(",");
  const rows = result.rows.map((row) =>
    result.columns.map((c) => escapeCsvCell(row[c.name])).join(","),
  );
  return [headers, ...rows].join("\n");
}

export function toJson(result: QueryResult): string {
  return JSON.stringify(result.rows, null, 2);
}

export function toTsv(rows: RowRecord[], columnNames: string[]): string {
  const header = columnNames.join("\t");
  const body = rows.map((row) =>
    columnNames
      .map((col) => (row[col] === null ? "NULL" : String(row[col] ?? "")))
      .join("\t"),
  );
  return [header, ...body].join("\n");
}

export function toExcelHtml(result: QueryResult): string {
  const ths = result.columns.map((c) => `<th>${c.name}</th>`).join("");
  const trs = result.rows
    .map(
      (row) =>
        `<tr>${result.columns
          .map((c) => `<td>${row[c.name] === null ? "" : String(row[c.name] ?? "")}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

export function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
