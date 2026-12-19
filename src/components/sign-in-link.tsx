"use client";

import type { ComponentProps } from "react";
import { useLocale } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

export function SignInLink(props: Omit<ComponentProps<typeof Link>, "href">) {
  const returnTo = `/${useLocale()}${usePathname()}`;
  return <Link {...props} href={{ pathname: "/enter", query: { returnTo } }} />;
}
