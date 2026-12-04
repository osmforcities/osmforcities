import { useState } from "react";
import { ApiError, apiClient } from "@/lib/api-client";
import type { ApiResponse, RefreshResponse } from "@/types/api";

export function useDatasetActions() {
  const [isLoading, setIsLoading] = useState(false);

  const saveDataset = async (
    datasetId: string,
    notifyWhenReady?: boolean
  ): Promise<{ success: boolean; error?: string; status?: number }> => {
    setIsLoading(true);
    try {
      const result = await apiClient.post<ApiResponse>(
        `/api/datasets/${datasetId}/save`,
        { datasetId, notifyWhenReady }
      );
      return { success: result.success };
    } catch (error) {
      console.error("Error saving dataset:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
        status: error instanceof ApiError ? error.status : undefined,
      };
    } finally {
      setIsLoading(false);
    }
  };

  const unsaveDataset = async (
    datasetId: string
  ): Promise<{ success: boolean; error?: string }> => {
    setIsLoading(true);
    try {
      const result = await apiClient.delete<ApiResponse>(
        `/api/datasets/${datasetId}/save`,
        { datasetId }
      );
      return { success: result.success };
    } catch (error) {
      console.error("Error unsaving dataset:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    } finally {
      setIsLoading(false);
    }
  };

  const refreshDataset = async (datasetId: string): Promise<RefreshResponse> => {
    setIsLoading(true);
    try {
      return await apiClient.post<RefreshResponse>(
        `/api/datasets/${datasetId}/refresh`
      );
    } catch (error) {
      console.error("Error refreshing dataset:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    } finally {
      setIsLoading(false);
    }
  };

  return {
    saveDataset,
    unsaveDataset,
    refreshDataset,
    isLoading,
  };
}
