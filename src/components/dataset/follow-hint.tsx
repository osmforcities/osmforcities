"use client";

import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useTranslations } from "next-intl";

const FollowingContext = createContext<
  [boolean, Dispatch<SetStateAction<boolean>>] | null
>(null);

/** Shares one follow state between a screen's Follow button and its text. */
export function FollowingProvider({
  initial,
  children,
}: {
  initial: boolean;
  children: ReactNode;
}) {
  const state = useState(initial);
  return (
    <FollowingContext.Provider value={state}>
      {children}
    </FollowingContext.Provider>
  );
}

/** The setter, so the Follow button can report a follow or unfollow. */
export function useSetFollowing() {
  return useContext(FollowingContext)?.[1];
}

const HINT = {
  ready: "notifyHintReady",
  available: "notifyHintAvailable",
  mapped: "notifyHintMapped",
} as const;

/** The screen's text, ending with "Follow to…" until the person follows. */
export function WithFollowHint({
  text,
  offer,
}: {
  text: string;
  offer: keyof typeof HINT;
}) {
  const t = useTranslations("DatasetPage");
  const following = useContext(FollowingContext)?.[0] ?? false;
  return following ? text : t("withFollowHint", { text, hint: t(HINT[offer]) });
}
