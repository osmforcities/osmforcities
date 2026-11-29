import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { Users, FileText, Activity } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type TabKey = "saved" | "users" | "templates" | "datasets";

interface DashboardTabsProps {
  isAdmin: boolean;
  context?: "dashboard" | "admin-users" | "admin-templates" | "admin-datasets";
  activeTab?: string;
}

const CONTEXT_TAB: Record<NonNullable<DashboardTabsProps["context"]>, TabKey> = {
  dashboard: "saved",
  "admin-users": "users",
  "admin-templates": "templates",
  "admin-datasets": "datasets",
};

export function DashboardTabs({ isAdmin, context = "dashboard", activeTab }: DashboardTabsProps) {
  const tabT = useTranslations("TabLayout");
  const navT = useTranslations("Navigation");

  const showAdminTabs = isAdmin || context !== "dashboard";
  const current = context === "dashboard" ? "saved" : activeTab ?? CONTEXT_TAB[context];

  const tabs: { key: TabKey; href: string; label: string; ariaLabel: string; icon?: ReactNode }[] = [
    { key: "saved", href: "/dashboard", label: tabT("saved"), ariaLabel: tabT("savedAriaLabel") },
    ...(showAdminTabs
      ? [
          { key: "users" as const, href: "/users", label: tabT("users"), ariaLabel: tabT("usersAriaLabel"), icon: <Users className="h-4 w-4" aria-hidden /> },
          { key: "templates" as const, href: "/templates", label: tabT("templates"), ariaLabel: tabT("templatesAriaLabel"), icon: <FileText className="h-4 w-4" aria-hidden /> },
          { key: "datasets" as const, href: "/datasets", label: tabT("datasetsTab"), ariaLabel: tabT("datasetsTabAriaLabel"), icon: <Activity className="h-4 w-4" aria-hidden /> },
        ]
      : []),
  ];

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-8 mb-8" data-testid="dashboard-tabs">
      <nav
        aria-label={navT("dashboard")}
        className="inline-flex h-10 w-full items-center justify-center rounded-md bg-gray-100 p-1 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
      >
        {tabs.map(({ key, href, label, ariaLabel, icon }) => {
          const isCurrent = key === current;
          return (
            <Link
              key={key}
              href={href}
              aria-current={isCurrent ? "page" : undefined}
              aria-label={ariaLabel}
              data-testid={`tab-${key}`}
              className={cn(
                "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 dark:ring-offset-gray-950 dark:focus-visible:ring-gray-800",
                isCurrent
                  ? "bg-white text-gray-950 shadow-sm dark:bg-gray-950 dark:text-gray-50"
                  : "hover:bg-gray-200 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-gray-50"
              )}
            >
              {icon}
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
