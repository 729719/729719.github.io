import { timingSafeEqual } from "node:crypto";

export type AppRole = "employee" | "manager";
export const MIN_MANAGER_CODE_LENGTH = 24;

export function isManagerCodeConfigured(value: string | undefined): value is string {
  return typeof value === "string" && value.length >= MIN_MANAGER_CODE_LENGTH;
}

export function matchesManagerCode(provided: string, configured: string | undefined): boolean {
  if (!isManagerCodeConfigured(configured)) return false;
  const suppliedBytes = Buffer.from(provided, "utf8");
  const configuredBytes = Buffer.from(configured, "utf8");
  return suppliedBytes.length === configuredBytes.length && timingSafeEqual(suppliedBytes, configuredBytes);
}
