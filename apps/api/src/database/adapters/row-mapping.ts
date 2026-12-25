import type { CellValue, RowRecord } from "@datagrip/contracts";

export function toCellValue(val: unknown): CellValue {
  if (val === null || val === undefined) return null;
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean")
    return val;
  if (typeof val === "bigint") return val.toString();
  if (Buffer.isBuffer(val)) return `0x${val.toString("hex")}`;
  if (val instanceof Uint8Array) return `0x${Buffer.from(val).toString("hex")}`;
  if (val instanceof Date) return val.toISOString();
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function rowToRecord(row: Record<string, unknown>): RowRecord {
  const mapped: RowRecord = {};
  for (const [key, value] of Object.entries(row)) {
    mapped[key] = toCellValue(value);
  }
  return mapped;
}
