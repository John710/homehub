import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Склеивает классы и снимает конфликты Tailwind (последний в группе побеждает). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
