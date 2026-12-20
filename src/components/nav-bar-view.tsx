import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import HamburgerMenu from "@/components/hamburger-menu";
import NavSearch from "@/components/nav-search";

/**
 * The navigation bar with the session already resolved. Kept apart from the
 * auth call so page stories can render the real chrome in the browser, where
 * next-auth and Prisma cannot load. Brand link always goes to / (home).
 */
export function NavBarView({ isLoggedIn }: { isLoggedIn: boolean }) {
  const t = useTranslations("Navigation");

  return (
    <nav className="sticky top-0 z-50 w-full border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 shadow-sm">
      <div className="w-full px-3 md:px-6">
        <div className="relative flex h-16 items-center justify-between">
          <Link
            href="/"
            className="flex items-center text-lg md:text-xl font-bold text-gray-900 transition-colors hover:text-gray-700"
            aria-label={t("brandName")}
          >
            <span className="p-2.5 md:p-0 md:me-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, next/image adds nothing */}
              <img src="/icon.svg" alt="" width={32} height={32} />
            </span>
            <span className="hidden md:inline">{t("brandName")}</span>
          </Link>

          <div className="flex flex-1 items-center justify-end mx-2 md:ms-8 md:me-4">
            <NavSearch />
          </div>

          <HamburgerMenu isLoggedIn={isLoggedIn} />
        </div>
      </div>
    </nav>
  );
}
