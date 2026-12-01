import crypto from "crypto";

export function makeId(prefix: string): string {
  const time = Date.now();
  const randomPart = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${time}-${randomPart}`;
}
