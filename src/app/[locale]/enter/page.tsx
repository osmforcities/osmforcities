import { Metadata } from "next";
import AuthForm from "@/components/auth-form";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Locale } from "next-intl";
import { signInPurpose } from "@/lib/sign-in-purpose";
import { SignInHeading } from "./sign-in-heading";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "EnterPage" });

  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
}

export default async function EnterPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ returnTo?: string | string[]; intent?: string | string[] }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { returnTo, intent } = await searchParams;
  const purpose = await signInPurpose(returnTo, intent, locale);

  return (
    <div className="min-h-screen bg-white dark:bg-black">
      <div className="flex flex-col items-center justify-center p-4 py-16">
        <div className="w-full max-w-sm space-y-8">
          <SignInHeading purpose={purpose} />
          <AuthForm returnTo={typeof returnTo === "string" ? returnTo : undefined} />
        </div>
      </div>
    </div>
  );
}
