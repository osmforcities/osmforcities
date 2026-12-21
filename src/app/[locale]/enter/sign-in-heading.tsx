import { useTranslations } from "next-intl";
import type { SignInPurpose } from "@/lib/sign-in-purpose";

type EnterT = ReturnType<typeof useTranslations<"EnterPage">>;

function headingText(purpose: SignInPurpose | null, t: EnterT) {
  if (!purpose) return { title: t("signIn") };
  if (!("intent" in purpose)) return { title: t("signInToSeeArea", purpose) };
  if (purpose.intent === "download") return { title: t("signInToDownload", purpose) };
  return { title: t("signInToFollow", purpose), lead: t("followLead") };
}

export function SignInHeading({ purpose }: { purpose: SignInPurpose | null }) {
  const { title, lead } = headingText(purpose, useTranslations("EnterPage"));

  return (
    <div className="space-y-2 text-center">
      <h1 className="text-2xl font-semibold text-balance text-black dark:text-white">{title}</h1>
      {lead && <p className="text-sm text-balance text-black/70 dark:text-white/70">{lead}</p>}
    </div>
  );
}
