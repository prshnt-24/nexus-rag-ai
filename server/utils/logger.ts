type LogLevel = "info" | "warn" | "error";

const SECRET_FIELD = /(?:password|secret|api[_-]?key|authorization|token|credential)/i;

function redactText(value: string): string {
  return value
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED]")
    .replace(/\b(Bearer\s+)\S+/gi, "$1[REDACTED]")
    .replace(/((?:api[_-]?)?key|password|secret|token)\s*[=:]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[REDACTED]@");
}

function sanitize(value: unknown, key = ""): unknown {
  if (SECRET_FIELD.test(key)) return "[REDACTED]";
  if (value instanceof Error) {
    const error = value as Error & { code?: unknown; status?: unknown };
    return {
      name: error.name,
      message: redactText(error.message),
      ...(typeof error.code === "string" ? { code: error.code } : {}),
      ...(typeof error.status === "number" ? { status: error.status } : {}),
    };
  }
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(item => sanitize(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, sanitize(childValue, childKey)]));
  }
  return value;
}

export function log(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  const record = sanitize({ timestamp: new Date().toISOString(), level, event, ...fields });
  const output = JSON.stringify(record);
  if (level === "error") console.error(output);
  else if (level === "warn") console.warn(output);
  else console.log(output);
}
