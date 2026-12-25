import { cn as baseCn } from "cn";

export function cn(...inputs: Parameters<typeof baseCn>): string {
  return baseCn(...inputs);
}
