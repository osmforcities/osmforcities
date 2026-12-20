"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { LAST_EMAIL_COOKIE } from "@/lib/last-email-cookie";

function readLastEmail(): string {
  try {
    const match = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${LAST_EMAIL_COOKIE}=`));
    return match
      ? decodeURIComponent(match.slice(LAST_EMAIL_COOKIE.length + 1))
      : "";
  } catch {
    return "";
  }
}

// Read at submit, not via useSearchParams: the page is statically rendered.
function readReturnTo(): string | undefined {
  return new URLSearchParams(window.location.search).get("returnTo") ?? undefined;
}

const LINK_ERROR_KEYS = {
  "invalid-token": "linkInvalid",
  "invalid-or-expired-token": "linkInvalid",
  "verification-failed": "linkFailed",
} as const;

function readLinkErrorKey() {
  const code = new URLSearchParams(window.location.search).get("error");
  return LINK_ERROR_KEYS[code as keyof typeof LINK_ERROR_KEYS];
}

export default function AuthForm() {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<"email" | "sent">("email");
  const [error, setError] = useState("");
  // Unticked by default: remembering the email needs the user's consent.
  const [remember, setRemember] = useState(false);
  const t = useTranslations("AuthForm");
  const locale = useLocale();

  // After mount, not in useState: the page is statically rendered.
  useEffect(() => {
    const lastEmail = readLastEmail();
    if (lastEmail) {
      setEmail((typed) => typed || lastEmail);
      setRemember(true);
    }
    const linkErrorKey = readLinkErrorKey();
    if (linkErrorKey) setError(t(linkErrorKey));
  }, [t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/send-magic-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          remember,
          locale,
          returnTo: readReturnTo(),
        }),
      });

      if (response.status === 400) {
        setError(t("invalidEmail"));
      } else if (response.status === 429) {
        setError(t("tooManyRequests"));
      } else if (!response.ok) {
        setError(t("genericError"));
      } else {
        setStep("sent");
      }
    } catch {
      setError(t("genericError"));
    } finally {
      setIsLoading(false);
    }
  };

  if (step === "sent") {
    return (
      <div className="text-center space-y-4">
        <div className="text-2xl">{t("emailIcon")}</div>
        <div>
          <h3 className="font-medium text-black dark:text-white">
            {t("checkYourEmail")}
          </h3>
          <p className="mt-1 text-sm text-black/70 dark:text-white/70">
            {t("sentLinkTo", { email })}
          </p>
        </div>

        <Button variant="ghost" size="sm" onClick={() => setStep("email")}>
          {t("tryDifferentEmail")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div
          role="alert"
          className="p-3 bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700 rounded text-red-700 dark:text-red-300 text-sm">
          {error}
        </div>
      )}

      <input
        type="email"
        name="email"
        autoComplete="email"
        aria-describedby="sign-in-notice"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("emailPlaceholder")}
        required
        className="w-full py-3 px-4 border-2 border-black/20 dark:border-white/20 rounded-lg bg-transparent text-black dark:text-white placeholder:text-black/50 dark:placeholder:text-white/50 focus:border-black dark:focus:border-white outline-none"
      />

      <label className="flex items-center gap-2 text-sm text-black/70 dark:text-white/70">
        <input
          type="checkbox"
          name="remember"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        <span>
          {t.rich("rememberEmail", {
            link: (chunks) => (
              <Link href="/privacy" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </span>
      </label>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full"
        disabled={!email || isLoading}
      >
        {isLoading ? t("sending") : t("continue")}
      </Button>

      <p
        id="sign-in-notice"
        className="text-xs text-center text-black/70 dark:text-white/70"
      >
        {t("signInNotice")}
      </p>
    </form>
  );
}
