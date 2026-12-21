"use client";

import type { ComponentProps } from "react";
import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import type { SignInIntent } from "@/lib/sign-in-purpose";

type SignInLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
  intent?: SignInIntent;
};

export function SignInLink({ intent, ...props }: SignInLinkProps) {
  const returnTo = `/${useLocale()}${usePathname()}`;
  const query = intent ? { returnTo, intent } : { returnTo };
  return <Link {...props} href={{ pathname: "/enter", query }} />;
}
