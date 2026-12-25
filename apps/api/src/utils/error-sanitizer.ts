export function redactSensitiveText(text: string): string {
  return text
    .replace(/(postgresql|postgres|mysql|mariadb):\/\/[^@\s]+@/gi, "$1://***:***@")
    .replace(/password=[^\s&;]+/gi, "password=***")
    .replace(/("password"\s*:\s*)"[^"]*"/gi, '$1"***"');
}

export function sanitizeDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Database operation failed";
  return redactSensitiveText(raw);
}
