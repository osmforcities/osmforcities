"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import {
  Download,
  RefreshCw,
  Mail,
  MailCheck,
  MailX,
  Share2,
  Check,
  Star,
} from "lucide-react";
import type { Dataset } from "@/schemas/dataset";
import { useDatasetDownload } from "@/hooks/useDatasetDownload";
import { useDatasetActions } from "@/hooks/useDatasetActions";
import { SignInLink } from "@/components/sign-in-link";
import { useEffect, useRef, useState } from "react";

type DatasetActionsSectionProps = {
  dataset: Dataset;
  savedCount?: number;
  saveLimit?: number;
  onRefreshed?: (lastChecked: Date) => void;
};

const UNFOLLOW_TINT =
  "data-unfollow-armed:hover:border-red-300 data-unfollow-armed:hover:bg-red-100 data-unfollow-armed:hover:text-red-700 data-unfollow-armed:focus-visible:border-red-300 data-unfollow-armed:focus-visible:bg-red-100 data-unfollow-armed:focus-visible:text-red-700 data-unfollow-armed:focus-visible:ring-red-500 dark:data-unfollow-armed:hover:border-red-800 dark:data-unfollow-armed:hover:bg-red-950 dark:data-unfollow-armed:hover:text-red-300 dark:data-unfollow-armed:focus-visible:border-red-800 dark:data-unfollow-armed:focus-visible:bg-red-950 dark:data-unfollow-armed:focus-visible:text-red-300";

export function DatasetActionsSection({
  dataset,
  savedCount = 0,
  saveLimit,
  onRefreshed,
}: DatasetActionsSectionProps) {
  const t = useTranslations("DatasetPage");
  const { downloadDataset } = useDatasetDownload();
  const { saveDataset, unsaveDataset, refreshDataset, isLoading } =
    useDatasetActions();

  const [isSaved, setIsSaved] = useState(dataset.isSaved || false);
  const [hasFollowError, setHasFollowError] = useState(false);
  const [unfollowArmed, setUnfollowArmed] = useState(true);
  const [saveCount, setSaveCount] = useState(savedCount);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasSyncError, setHasSyncError] = useState(false);
  // Derived from the prop: router.refresh() keeps client state, so a seeded flag would miss the bake landing.
  const [isRebuildQueued, setIsRebuildQueued] = useState(false);
  const isRebuildPending = isRebuildQueued || dataset.tilesState === "pending";
  const [isFeatured, setIsFeatured] = useState(dataset.isFeatured ?? false);
  const [isFeaturingLoading, setIsFeaturingLoading] = useState(false);
  const [hasFeatureError, setHasFeatureError] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  // Polite announcement for async action outcomes (share/refresh) so screen-reader
  // users get feedback the visual-only icon/label changes don't provide.
  const [statusMessage, setStatusMessage] = useState("");
  // Handle for the share "copied" reset, so overlapping clicks and unmount don't
  // leave a stale timer firing setState.
  const shareTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (shareTimer.current) clearTimeout(shareTimer.current);
    },
    []
  );

  const atLimit =
    !isSaved && saveLimit !== undefined && saveCount >= saveLimit;

  // undefined means the producer predates the field: treated as signed in
  const signedOut = dataset.canSave === false;

  // One save-button state drives label and tooltip so they cannot drift.
  const saveLabel = isSaved
    ? { text: t("savedTitle"), title: t("unsaveTooltip") }
    : atLimit
      ? { text: t("saveLimitReached"), title: t("saveLimitReached") }
      : { text: t("save"), title: t("saveTooltip") };

  const downloadButton = {
    className: "h-8 flex-1 text-sm",
    variant: "outline",
    "aria-label": t("downloadData"),
  } as const;
  const downloadLabel = (
    <>
      <Download className="h-4 w-4" />
      {t("download")}
    </>
  );

  const handleToggleSave = async () => {
    setHasFollowError(false);
    try {
      if (isSaved) {
        const result = await unsaveDataset(dataset.id);
        if (result.success) {
          setIsSaved(false);
          setSaveCount((c) => Math.max(0, c - 1));
        } else {
          throw new Error(result.error);
        }
      } else {
        const result = await saveDataset(dataset.id);
        if (result.success) {
          setIsSaved(true);
          setUnfollowArmed(false);
          setSaveCount((c) => c + 1);
        } else if (result.error === "save_limit_reached") {
          setSaveCount(saveLimit ?? saveCount);
        } else {
          throw new Error(result.error);
        }
      }
    } catch (error) {
      console.error("Error toggling save:", error);
      setHasFollowError(true);
    }
  };

  const handleShare = async () => {
    if (shareTimer.current) clearTimeout(shareTimer.current);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareCopied(true);
      setStatusMessage(t("linkCopied"));
    } catch (error) {
      console.error("Error copying dataset link:", error);
      setShareCopied(false);
      setStatusMessage(t("linkCopyFailed"));
    }
    // Clear the transient share state (label + sr-only announcement) after a
    // beat, whether the copy succeeded or failed.
    shareTimer.current = setTimeout(() => {
      setShareCopied(false);
      setStatusMessage("");
    }, 2000);
  };

  const handleToggleFeatured = async () => {
    setHasFeatureError(false);
    setIsFeaturingLoading(true);
    try {
      const res = await fetch(`/api/datasets/${dataset.id}/feature`, {
        method: "PUT",
      });
      if (!res.ok) throw new Error("Failed to toggle featured status");
      const data = await res.json();
      setIsFeatured(data.isFeatured);
    } catch (error) {
      console.error("Error toggling featured status:", error);
      setHasFeatureError(true);
    } finally {
      setIsFeaturingLoading(false);
    }
  };

  const handleRefresh = async () => {
    setHasSyncError(false);
    setIsRefreshing(true);
    setStatusMessage(t("refreshing"));
    try {
      const result = await refreshDataset(dataset.id);
      if (result.success) {
        if (result.tilesState === "pending") {
          setIsRebuildQueued(true);
          setStatusMessage(t("rebuildQueued"));
        } else {
          // An empty dataset has no bake to queue and is synced as it stands
          onRefreshed?.(new Date());
          setStatusMessage(t("datasetSynced"));
        }
      } else {
        throw new Error(result.error);
      }
    } catch (error) {
      console.error("Error refreshing dataset:", error);
      setStatusMessage("");
      setHasSyncError(true);
    } finally {
      setIsRefreshing(false);
    }
  };

  const showAdmin = dataset.canFeature || dataset.canRefresh;

  return (
    <div className="flex flex-col gap-2 pt-2">
      {/* Screen-reader announcements for async action outcomes (share/refresh). */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {statusMessage}
      </div>
      {signedOut ? (
        <Button
          asChild
          className="h-8 w-full text-sm"
          title={t("signInToSave")}
          data-testid="dataset-save-button"
        >
          <SignInLink intent="follow">
            <Mail className="h-4 w-4" />
            {t("save")}
          </SignInLink>
        </Button>
      ) : (
        <Button
          onClick={handleToggleSave}
          onMouseLeave={() => setUnfollowArmed(true)}
          onFocus={() => setUnfollowArmed(true)}
          data-unfollow-armed={isSaved && unfollowArmed ? "" : undefined}
          disabled={isLoading || atLimit}
          className={`group h-8 w-full text-sm ${UNFOLLOW_TINT}`}
          variant={isSaved ? "outline" : "default"}
          title={saveLabel.title}
          data-testid={isSaved ? "dataset-unsave-button" : "dataset-save-button"}
        >
          {isSaved ? (
            <>
              <span className="contents group-data-unfollow-armed:group-hover:hidden group-data-unfollow-armed:group-focus-visible:hidden">
                <MailCheck className="h-4 w-4" />
                {saveLabel.text}
              </span>
              <span
                data-testid="unfollow-hint"
                className="hidden group-data-unfollow-armed:group-hover:contents group-data-unfollow-armed:group-focus-visible:contents"
              >
                <MailX className="h-4 w-4" />
                {t("unsave")}
              </span>
            </>
          ) : (
            <>
              <Mail className="h-4 w-4" />
              {saveLabel.text}
            </>
          )}
        </Button>
      )}
      {hasFollowError && (
        <p role="alert" className="text-sm text-red-600">
          {isSaved ? t("unfollowError") : t("followError")}
        </p>
      )}
      {atLimit && saveLimit !== undefined && (
        <p
          role="alert"
          data-testid="save-limit-message"
          className="text-sm text-amber-700 dark:text-amber-500"
        >
          {t.rich("saveLimitMessage", {
            limit: saveLimit,
            link: (chunks) => (
              <Link href="/dashboard" size="sm" variant="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      )}

      {/* Secondary toolbar — labelled icon actions, mirroring the primary and
          admin rows. */}
      <div className="flex gap-2">
        {signedOut && dataset.hasGeojson ? (
          <Button asChild {...downloadButton} title={t("signInToDownload")}>
            <SignInLink intent="download">{downloadLabel}</SignInLink>
          </Button>
        ) : (
          <Button
            {...downloadButton}
            onClick={() => downloadDataset(dataset)}
            disabled={!dataset.hasGeojson}
            title={t("downloadData")}
          >
            {downloadLabel}
          </Button>
        )}
        <Button
          onClick={handleShare}
          className="h-8 flex-1 text-sm"
          variant="outline"
          title={t("shareTooltip")}
          aria-label={shareCopied ? t("shareCopied") : t("share")}
        >
          {shareCopied ? (
            <span className="inline-flex items-center gap-1.5 text-olive-600">
              <Check className="h-4 w-4" />
              <span className="font-medium">{t("shareCopied")}</span>
            </span>
          ) : (
            <>
              <Share2 className="h-4 w-4" />
              {t("share")}
            </>
          )}
        </Button>
      </div>

      {/* Admin cluster — not rendered at all for regular users. */}
      {showAdmin && (
        <div className="mt-0.5 flex flex-col gap-2 border-t border-dashed border-gray-200 pt-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-gray-400">
            {t("admin")}
          </p>
          <div className="flex gap-2">
            {dataset.canRefresh && (
              <Button
                onClick={handleRefresh}
                disabled={!dataset.isActive || isRefreshing || isRebuildPending}
                aria-busy={isRefreshing}
                className="h-8 flex-1 text-xs"
                variant="outline"
                title={
                  !dataset.isActive
                    ? t("refreshInactiveTitle")
                    : t("refreshTitle")
                }
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
                />
                {isRefreshing
                  ? t("refreshing")
                  : isRebuildPending
                    ? t("rebuildPending")
                    : t("refreshData")}
              </Button>
            )}
            {dataset.canFeature && (
              <Button
                onClick={handleToggleFeatured}
                disabled={isFeaturingLoading}
                className="h-8 flex-1 text-xs"
                variant="outline"
                title={isFeatured ? t("unfeatureTitle") : t("featureTitle")}
              >
                <Star
                  className={`h-3.5 w-3.5 ${isFeatured ? "fill-current" : ""}`}
                />
                {isFeatured ? t("unfeature") : t("feature")}
              </Button>
            )}
          </div>
          {hasSyncError && (
            <p role="alert" className="text-sm text-red-600">
              {t("syncError")}
            </p>
          )}
          {hasFeatureError && (
            <p role="alert" className="text-sm text-red-600">
              {t("featureError")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
