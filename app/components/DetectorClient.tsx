"use client";

import { useCallback, useEffect, useState } from "react";

import {
  AnalyzeData,
  AnalyzeErrorResponse,
  AnalyzeResponse
} from "@/lib/types";

import LoadingSteps from "./LoadingSteps";
import ResultCard from "./ResultCard";
import SearchBar from "./SearchBar";

type FetchState = {
  isLoading: boolean;
  error: string | null;
  result: AnalyzeData | null;
};

function parseQueryUrl(): string {
  if (typeof window === "undefined") {
    return "";
  }

  const params = new URLSearchParams(window.location.search);
  return params.get("url")?.trim() ?? "";
}

export default function DetectorClient() {
  const [initialUrl, setInitialUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState<FetchState>({
    isLoading: false,
    error: null,
    result: null
  });

  const analyze = useCallback(async (url: string) => {
    setState({ isLoading: true, error: null, result: null });

    if (typeof window !== "undefined") {
      const query = `?url=${encodeURIComponent(url)}`;
      window.history.replaceState({}, "", query);
      setInitialUrl(url);
    }

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({ url })
      });

      const data =
        (await response.json()) as AnalyzeResponse | AnalyzeErrorResponse;

      if (!response.ok || data.status === "error") {
        const message =
          data.status === "error" ? data.error : "Failed to analyze site.";
        throw new Error(message);
      }

      setState({ isLoading: false, error: null, result: data.data });
    } catch (error) {
      setState({
        isLoading: false,
        error: error instanceof Error ? error.message : "Unexpected error.",
        result: null
      });
    }
  }, []);

  useEffect(() => {
    const urlFromQuery = parseQueryUrl();
    if (!urlFromQuery) {
      return;
    }

    setInitialUrl(urlFromQuery);
    void analyze(urlFromQuery);
  }, [analyze]);

  async function handleShare() {
    if (!state.result || typeof window === "undefined") {
      return;
    }

    const shareUrl = `${window.location.origin}/?url=${encodeURIComponent(
      state.result.url
    )}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Stack for ${state.result.domain}`,
          text: `I scanned ${state.result.domain} with Stack Detector by Reality Shifting Tech.`,
          url: shareUrl
        });
        return;
      } catch {
        // Fall through to clipboard.
      }
    }

    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <SearchBar defaultValue={initialUrl} disabled={state.isLoading} onSubmitUrl={analyze} />

      {state.isLoading ? <LoadingSteps /> : null}

      {state.error ? (
        <div className="glass-card border border-red-300/70 bg-red-50/80 p-4 text-sm text-red-800">
          {state.error}
        </div>
      ) : null}

      {state.result ? (
        <div className="space-y-4">
          <ResultCard result={state.result} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              className="text-xs font-medium text-ink/65 underline decoration-ink/20 underline-offset-4 transition hover:text-ink"
              href="https://realityshifting.tech"
              rel="noreferrer"
              target="_blank"
            >
              More tools from realityshifting.tech
            </a>
            <button
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent/90"
              type="button"
              onClick={handleShare}
            >
              {copied ? "Link copied" : "Share this stack"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
