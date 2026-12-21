import { useTranslations } from "next-intl";
import type { SignInPurpose } from "@/lib/sign-in-purpose";

export function SignInHeading({ purpose }: { purpose: SignInPurpose | null }) {
  const t = useTranslations("EnterPage");
  const following = purpose?.intent === "follow";
  const title = !purpose
    ? t("signIn")
    : following
      ? t("signInToFollow", purpose)
      : t("signInToDownload", purpose);

  return (
    <div className="space-y-2 text-center">
      <h1 className="text-2xl font-semibold text-balance text-black dark:text-white">{title}</h1>
      {following && (
        <p className="text-sm text-balance text-black/70 dark:text-white/70">{t("followLead")}</p>
      )}
    </div>
  );
}
