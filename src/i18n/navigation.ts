/**
 * HomeHub — навигация, знающая о языке.
 *
 * Вместо next/link и next/navigation приложение использует обёртки отсюда: они сами
 * добавляют префикс языка и сохраняют его при переходах.
 */

import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
