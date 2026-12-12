"use client";

import { useState, useMemo, useEffect, useRef, useContext } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations, useLocale } from "next-intl";
import {
  Button,
  ComboBox,
  ComboBoxStateContext,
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
  id: "no-results" | "error" | "loading";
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

/**
 * The combobox opens its menu only on input changes, so rows that arrive
 * later (a finished search) would stay hidden without this.
 */
function OpenMenuOnNewRows({ rows }: { rows: SearchResultItem[] }) {
  const state = useContext(ComboBoxStateContext);
  const openedFor = useRef<SearchResultItem[] | null>(null);

  useEffect(() => {
    if (rows.length === 0) openedFor.current = null;
    if (!state || rows.length === 0 || openedFor.current === rows) return;
    openedFor.current = rows;
    if (!state.isOpen) state.open(null, "manual");
  }, [rows, state]);

  return null;
}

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
  const isSearching = isLoading && !cacheOnly;
  const canSearch = term.length >= MIN_SEARCH_CHARS;

  const submitSearch = () => {
    if (!canSearch) return;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    setDebouncedSearchTerm(term);
    setSubmittedTerm(term);
    if (error && term === submittedTerm) refetch();
  };

  const searchResults = useMemo((): SearchResultItem[] => {
    if (term.length < MIN_SEARCH_CHARS) return [];
    if (isSearching) {
      return [createSpecialSearchItem("loading", t("searching"))];
    }
    if (error) return [createSpecialSearchItem("error", t("searchFailed"))];
    if (data == null || debouncedSearchTerm !== term) return [];
    if (areas.length === 0) {
      return [createSpecialSearchItem("no-results", t("noAreasFound"))];
    }
    return areas;
  }, [term, debouncedSearchTerm, data, areas, isSearching, error, t]);

  const announcement = (() => {
    if (term.length === 0) return "";
    if (!canSearch) {
      return t("typeMoreChars", {
        count: MIN_SEARCH_CHARS - term.length,
      } as Parameters<typeof t>[1]);
    }
    if (isSearching) return t("searching");
    if (error) return t("searchFailed");
    if (searchResults.length === 0) return t("pressEnterToSearch");
    if (areas.length === 0) return t("noAreasFound");
    return t("areasFound", { count: areas.length });
  })();

  const handleInputChange = (value: string) => {
    if (value.trim() !== submittedTerm) setSubmittedTerm("");
    setInputValue(value);
  };

  const handleSelectionChange = (selectedKey: React.Key | null) => {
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
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <ComboBox
        items={searchResults}
        inputValue={inputValue}
        onInputChange={handleInputChange}
        selectedKey={null}
        onSelectionChange={handleSelectionChange}
        menuTrigger="input"
        className="relative"
      >
        <OpenMenuOnNewRows rows={searchResults} />
        <div className="relative flex rounded border border-border focus-within:border-olive-500 focus-within:ring-2 focus-within:ring-olive-500/20">
          <Input
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            data-testid="nav-search-input"
            autoFocus
            enterKeyHint="search"
            onKeyDown={handleKeyDown}
            onBlur={(event) => {
              const stillInside = event.currentTarget.parentElement?.contains(
                event.relatedTarget as Node | null
              );
              if (inputValue === "" && !stillInside) collapse();
            }}
            className={`w-full px-3 py-1.5 text-sm border-0 rounded-s focus:outline-none bg-white transition-all duration-150 ${
              term.length > 0 && !canSearch
                ? "text-gray-500"
                : canSearch
                ? "text-gray-900"
                : ""
            }`}
          />
          {canSearch && (
            // A React Aria Button here would become the combobox menu trigger.
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={submitSearch}
              tabIndex={-1}
              aria-label={t("searchButton")}
              className="my-1 flex shrink-0 items-center gap-1 rounded bg-olive-600 px-2 text-xs font-semibold text-white transition-colors hover:bg-olive-700 md:px-2.5"
            >
              <Search className="h-4 w-4 md:h-3.5 md:w-3.5" aria-hidden />
              <span className="hidden md:inline">{t("searchButton")}</span>
            </button>
          )}
          <Button
            className="px-2 py-1.5 border-0 rounded-e bg-white hover:bg-olive-100 focus:outline-none transition-all duration-150"
            onPress={collapseToTrigger}
            excludeFromTabOrder
            aria-label={t("clearSearch")}
          >
            <X size={16} className="text-gray-600 hover:text-gray-900" />
          </Button>
        </div>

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
                  <AreaSearchResult area={item as AreaSearchResultData} />
                </ListBoxItem>
              );
            }}
          </ListBox>
        </Popover>
      </ComboBox>
    </div>
  );
}

export default NavSearch;
