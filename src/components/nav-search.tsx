"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations, useLocale } from "next-intl";
import {
  Button,
  ComboBox,
  Input,
  ListBox,
  ListBoxItem,
  Popover,
} from "react-aria-components";
import { Search, X } from "lucide-react";
import { useAreaSearch } from "@/hooks/useAreaSearch";
import type { AreaSearchResult as AreaSearchResultData } from "@/lib/area-search";
import { AreaSearchResult } from "@/components/area-search-result";

type SearchResultItem = AreaSearchResultData | SpecialSearchItem;

type SpecialSearchItem = {
  id: "no-results" | "error" | "loading" | "need-more-chars" | "search";
  name: string;
  displayName: "";
  osmType: "";
  class: "";
  type: "";
  addresstype: undefined;
  boundingBox: [0, 0, 0, 0];
  countryCode: undefined;
  country: undefined;
};

const MIN_SEARCH_CHARS = 3;
const NO_AREAS: AreaSearchResultData[] = [];

/**
 * Creates a special search item with the given id and name
 */
const createSpecialSearchItem = (
  id: SpecialSearchItem["id"],
  name: string
): SpecialSearchItem => ({
  id,
  name,
  displayName: "",
  osmType: "",
  class: "",
  type: "",
  addresstype: undefined,
  boundingBox: [0, 0, 0, 0],
  countryCode: undefined,
  country: undefined,
});

function NavSearch() {
  const t = useTranslations("NavSearch");
  const locale = useLocale();
  const router = useRouter();

  const [inputValue, setInputValue] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [submittedTerm, setSubmittedTerm] = useState("");
  const [isExpanded, setIsExpanded] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const term = inputValue.trim();

  // Debounce the search term with 500ms delay
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (term.length >= MIN_SEARCH_CHARS) {
      searchTimeoutRef.current = setTimeout(() => {
        setDebouncedSearchTerm(term);
      }, 500);
    } else {
      setDebouncedSearchTerm("");
    }

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [term]);

  const cacheOnly = debouncedSearchTerm !== submittedTerm;
  const { data, isLoading, error, refetch } = useAreaSearch({
    searchTerm: debouncedSearchTerm,
    language: locale,
    cacheOnly,
    enabled: debouncedSearchTerm.length >= MIN_SEARCH_CHARS,
  });
  const areas = data ?? NO_AREAS;
  const notSearchedYet =
    data === null && term.length >= MIN_SEARCH_CHARS && !isLoading;
  const searchPrompt = t.markup("searchFor", { term, strong: (chunks) => chunks });

  const submitSearch = () => {
    if (term.length < MIN_SEARCH_CHARS) return;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setDebouncedSearchTerm(term);
    setSubmittedTerm(term);
    if (error && term === submittedTerm) refetch();
  };

  const searchResults = useMemo((): SearchResultItem[] => {
    // Show "need more chars" message when input is 1-2 characters
    if (term.length > 0 && term.length < MIN_SEARCH_CHARS) {
      const charsNeeded = MIN_SEARCH_CHARS - term.length;
      return [
        createSpecialSearchItem(
          "need-more-chars",
          t("typeMoreChars", { count: charsNeeded } as Parameters<typeof t>[1])
        ),
      ];
    }

    // Don't show dropdown for empty input
    if (term.length === 0) return [];

    // Show loading state when:
    // 1. Input is >= 3 chars but debounced search hasn't triggered yet (debounce period)
    // 2. API is actually loading
    if (
      (term.length >= MIN_SEARCH_CHARS &&
        debouncedSearchTerm.length < MIN_SEARCH_CHARS) ||
      isLoading
    ) {
      return [
        createSpecialSearchItem("loading", t("searching") || "Searching..."),
      ];
    }

    // Show error state
    if (error) {
      return [createSpecialSearchItem("error", t("searchFailed"))];
    }

    if (notSearchedYet) {
      return [
        createSpecialSearchItem("search", searchPrompt),
      ];
    }

    // Show no results when we have a valid search but no results
    if (areas.length === 0) {
      return [createSpecialSearchItem("no-results", t("noAreasFound"))];
    }

    return areas;
  }, [term, debouncedSearchTerm, areas, isLoading, error, notSearchedYet, searchPrompt, t]);

  const handleInputChange = (value: string) => {
    if (value.trim() !== submittedTerm) setSubmittedTerm("");
    setInputValue(value);
  };

  const handleSelectionChange = (selectedKey: React.Key | null) => {
    if (selectedKey === "search") {
      submitSearch();
      return;
    }
    const selectedArea = areas.find(
      (area) => area.id.toString() === selectedKey
    );
    if (selectedArea) {
      collapse();
      router.push(`/area/${selectedArea.id}`);
    }
  };

  const collapse = () => {
    setInputValue("");
    setDebouncedSearchTerm("");
    setSubmittedTerm("");
    setIsExpanded(false);
  };

  const collapseToTrigger = () => {
    collapse();
    restoreFocusRef.current = true;
  };

  useEffect(() => {
    if (!isExpanded && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isExpanded]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") collapseToTrigger();
    if (
      event.key === "Enter" &&
      !event.currentTarget.getAttribute("aria-activedescendant")
    ) {
      submitSearch();
    }
  };

  if (!isExpanded) {
    return (
      <Button
        ref={triggerRef}
        onPress={() => setIsExpanded(true)}
        data-testid="nav-search-open"
        className="flex items-center gap-2 rounded p-3 font-medium text-gray-600 transition-colors hover:bg-olive-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-olive-500 focus-visible:ring-offset-2 md:px-4 md:py-2 md:text-sm md:font-semibold md:text-gray-900"
      >
        <Search className="h-7 w-7 md:h-4 md:w-4" aria-hidden />
        <span className="sr-only md:not-sr-only">{t("searchPlaceholder")}</span>
      </Button>
    );
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-center bg-white px-3 md:static md:flex-1 md:px-0">
      {/* Screen reader announcements for search state changes */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {term.length > 0 &&
          term.length < MIN_SEARCH_CHARS &&
          t("typeMoreChars", {
            count: MIN_SEARCH_CHARS - term.length,
          } as Parameters<typeof t>[1])}
        {isLoading && t("searching")}
        {error && t("searchFailed")}
        {areas.length > 0 && t("areasFound", { count: areas.length })}
        {notSearchedYet && searchPrompt}
        {!notSearchedYet &&
          areas.length === 0 &&
          term.length >= MIN_SEARCH_CHARS &&
          !isLoading &&
          !error &&
          t("noAreasFound")}
      </div>

      <ComboBox
        items={searchResults}
        inputValue={inputValue}
        onInputChange={handleInputChange}
        selectedKey={null}
        onSelectionChange={handleSelectionChange}
        allowsEmptyCollection
        menuTrigger="input"
        className="relative"
      >
        <div className="relative flex rounded border border-border focus-within:border-olive-500 focus-within:ring-2 focus-within:ring-olive-500/20">
          <Input
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            data-testid="nav-search-input"
            autoFocus
            onKeyDown={handleKeyDown}
            onBlur={(event) => {
              const stillInside = event.currentTarget.parentElement?.contains(
                event.relatedTarget as Node | null
              );
              if (inputValue === "" && !stillInside) collapse();
            }}
            className={`w-full px-3 py-1.5 text-sm border-0 rounded-s focus:outline-none bg-white transition-all duration-150 ${
              term.length > 0 && term.length < MIN_SEARCH_CHARS
                ? "text-gray-500"
                : term.length >= MIN_SEARCH_CHARS
                ? "text-gray-900"
                : ""
            }`}
          />
          <Button
            className="px-2 py-1.5 border-0 rounded-e bg-white hover:bg-olive-100 focus:outline-none transition-all duration-150"
            onPress={collapseToTrigger}
            excludeFromTabOrder
            aria-label={t("clearSearch")}
          >
            <X size={16} className="text-gray-600 hover:text-gray-900" />
          </Button>
        </div>

        {term.length > 0 && (
          <Popover
            className="mt-1 bg-white border border-gray-200 rounded-[4px] shadow-xl z-50 max-h-80 overflow-y-auto"
            style={{ width: "var(--trigger-width)" }}
          >
            <ListBox className="outline-none py-2">
              {(item: SearchResultItem) => {
                if (item.id === "no-results" || item.id === "error") {
                  return (
                    <ListBoxItem
                      key={item.id}
                      id={item.id}
                      textValue={item.name}
                      className="px-4 py-2.5 text-sm text-gray-500"
                    >
                      <p>{item.name}</p>
                      {item.id === "no-results" && (
                        <p className="mt-0.5 text-xs">{t("searchHint")}</p>
                      )}
                    </ListBoxItem>
                  );
                }

                if (item.id === "search") {
                  return (
                    <ListBoxItem
                      key={item.id}
                      id={item.id}
                      textValue={inputValue}
                      className="flex cursor-pointer items-center px-4 py-2.5 text-sm text-gray-900 data-[focused]:bg-olive-100 data-[hovered]:bg-olive-100"
                    >
                      <Search className="me-2 h-4 w-4 text-gray-500" aria-hidden />
                      <span>
                        {t.rich("searchFor", {
                          term,
                          strong: (chunks) => <strong className="font-semibold">{chunks}</strong>,
                        })}
                      </span>
                    </ListBoxItem>
                  );
                }

                if (item.id === "loading") {
                  return (
                    <ListBoxItem
                      key={item.id}
                      id={item.id}
                      className="px-4 py-2.5 text-sm text-gray-500 flex items-center"
                    >
                      <div className="animate-spin h-4 w-4 border-2 border-gray-400 border-t-transparent rounded-full me-2" />
                      {item.name}
                    </ListBoxItem>
                  );
                }

                return (
                  <ListBoxItem
                    key={item.id.toString()}
                    id={item.id.toString()}
                    textValue={item.name}
                    className="px-4 py-3 cursor-pointer transition-all duration-150 ease-in-out data-[hovered]:bg-olive-100 data-[hovered]:shadow-sm data-[focused]:bg-olive-100 data-[focused]:outline-none data-[selected]:bg-olive-200 data-[selected]:shadow-md data-[selected]:font-semibold"
                  >
                    {typeof item.id === "number" ? (
                      <AreaSearchResult area={item as AreaSearchResultData} />
                    ) : (
                      <p className="font-medium text-sm text-gray-900 truncate">
                        {item.name}
                      </p>
                    )}
                  </ListBoxItem>
                );
              }}
            </ListBox>
          </Popover>
        )}
      </ComboBox>
    </div>
  );
}

export default NavSearch;
