/**
 * HomeHub — locale-aware navigation.
 *
 * Instead of next/link and next/navigation the app uses the wrappers from here: they
 * add the language prefix themselves and keep it across navigations.
 */

import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
