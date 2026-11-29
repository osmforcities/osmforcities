import type { Metadata } from "next";
import Script from "next/script";
import { Geist, Geist_Mono } from "next/font/google";
import "../globals.css";
import NavBar from "@/components/nav-bar";
import { QueryProvider } from "@/hooks/QueryProvider";
import { NextIntlClientProvider, hasLocale, Locale } from "next-intl";
import { getMessages } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { StructuredData } from "@/components/structured-data";
import { DEFAULT_SEO } from "@/lib/metadata";
import { LOCALES } from "@/i18n/constants";
import { AriaLocaleProvider } from "@/components/aria-locale-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: DEFAULT_SEO.title,
    description: DEFAULT_SEO.description,
    manifest: '/site.webmanifest',
    icons: {
      icon: [
        { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
        { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      ],
      apple: '/apple-touch-icon.png',
    },
    openGraph: {
      title: DEFAULT_SEO.title,
      description: DEFAULT_SEO.description,
      images: "/og-image.png",
    },
  };
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const typedLocale = locale as Locale;
  if (!hasLocale(routing.locales, typedLocale)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={typedLocale} dir={LOCALES[typedLocale].dir}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {/* Organization structured data */}
        <StructuredData
          id="structured-data-organization"
          schema={{
            "@context": "https://schema.org",
            "@type": "Organization",
            name: DEFAULT_SEO.title,
            url: DEFAULT_SEO.siteUrl,
            description: DEFAULT_SEO.description,
            logo: {
              "@type": "ImageObject",
              url: `${DEFAULT_SEO.siteUrl}/icon-512.png`,
            },
            sameAs: [
              "https://github.com/osmforcities/osmforcities",
              "https://www.openstreetmap.org/",
            ],
          }}
        />

        {process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID &&
          process.env.NEXT_PUBLIC_UMAMI_URL && (
            <Script
              src={`${process.env.NEXT_PUBLIC_UMAMI_URL}/script.js`}
              data-website-id={process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID}
              strategy="afterInteractive"
            />
          )}
        <QueryProvider>
          <NextIntlClientProvider messages={messages}>
            <AriaLocaleProvider>
              <div className="min-h-screen flex flex-col">
                <NavBar />
                <main className="flex-1">{children}</main>
              </div>
            </AriaLocaleProvider>
          </NextIntlClientProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
