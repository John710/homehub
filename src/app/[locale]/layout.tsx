import type { Metadata } from "next";
import { Inter, Literata } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { ConfirmProvider } from "@/components/providers/confirm-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { localeCookieName, locales } from "@/i18n/catalogue-config";
import { localeBootstrapScript } from "@/i18n/locale-bootstrap";
import { routing } from "@/i18n/routing";
import "../globals.css";

/** Inter — the interface, Literata — headings (as in familee). */
const inter = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
  display: "swap",
});

const literata = Literata({
  subsets: ["latin", "cyrillic"],
  variable: "--font-literata",
  display: "swap",
});

/** All locales (including future ones) are built ahead of time. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const t = await getTranslations({ locale, namespace: "app" });

  return {
    title: { default: t("name"), template: `%s — ${t("name")}` },
    description: t("description"),
    icons: { icon: "/icon.svg" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  /** Allows rendering pages with dictionaries statically. */
  setRequestLocale(locale);

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${literata.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed bootstrap with JSON-escaped build-time configuration
          dangerouslySetInnerHTML={{
            __html: localeBootstrapScript({
              cookieName: localeCookieName,
              locales,
              serverLocale: locale,
            }),
          }}
        />
      </head>
      <body className="flex min-h-dvh flex-col antialiased">
        <NextIntlClientProvider>
          <ThemeProvider>
            <ConfirmProvider>{children}</ConfirmProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
