"use client";

import Image from "next/image";
import { useMemo, useState } from "react";

import { AnalyzeData, DetectionConfidence } from "@/lib/types";
import { groupTechnologiesByCategory } from "@/lib/utils";

import StackIcon from "./StackIcon";

type ResultCardProps = {
  result: AnalyzeData;
};

type ThirdPartyCategory = AnalyzeData["thirdParties"][number]["category"];

const confidenceStyle: Record<DetectionConfidence, string> = {
  high: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-slate-200 text-slate-700"
};

const confidenceScore: Record<DetectionConfidence, number> = {
  high: 90,
  medium: 70,
  low: 45
};

const confidenceRisk: Record<DetectionConfidence, string> = {
  high: "Low false-positive risk",
  medium: "Moderate false-positive risk",
  low: "Higher false-positive risk"
};

const thirdPartyCategoryIcons: Partial<Record<ThirdPartyCategory, string>> = {
  Analytics: "googleanalytics",
  Ads: "googleads",
  Payments: "stripe",
  Support: "intercom",
  Social: "facebook",
  Video: "youtube",
  "Tag Manager": "googletagmanager",
  Monitoring: "sentry",
  "CDN/Assets": "cloudflare"
};

function shorten(value: string, max = 120): string {
  if (value.length <= max) {
    return value;
  }

  return `${value.slice(0, max - 1)}…`;
}

function metricChip(label: string, value: string) {
  return (
    <div className="rounded-xl border border-black/10 bg-white/70 px-3 py-2">
      <p className="text-[10px] font-mono uppercase tracking-wider text-ink/55">{label}</p>
      <p className="text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function renderedStatus(result: AnalyzeData): string {
  if (result.renderedScan.status === "success") {
    const duration = result.renderedScan.durationMs ?? 0;
    return `Enabled (${duration} ms)`;
  }

  if (result.renderedScan.status === "failed") {
    return "Failed";
  }

  return "Skipped";
}

function profileValue(value: string | null): string {
  return value ?? "Not detected";
}

function extractBaseTechnologyName(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/\s*\(.*\)\s*$/, "").trim() || null;
}

function detectSignalSources(evidence: string[]): string[] {
  const joined = evidence.join(" ").toLowerCase();
  const sources: string[] = [];

  if (joined.includes("script") || joined.includes("cdn") || joined.includes("package")) {
    sources.push("Scripts");
  }

  if (joined.includes("header") || joined.includes("x-powered-by") || joined.includes("server")) {
    sources.push("Headers");
  }

  if (
    joined.includes("html") ||
    joined.includes("markup") ||
    joined.includes("template") ||
    joined.includes("dom")
  ) {
    sources.push("HTML/DOM");
  }

  if (joined.includes("cookie") || joined.includes("session")) {
    sources.push("Cookies");
  }

  if (joined.includes("request") || joined.includes("endpoint") || joined.includes("response")) {
    sources.push("Network");
  }

  if (sources.length === 0) {
    return ["Heuristic"];
  }

  return sources;
}

function categoryInterpretation(category: string): string {
  switch (category) {
    case "Framework":
      return "Likely core app framework that shapes routing/rendering and build system.";
    case "UI":
      return "UI layer/tools used for styling and component behavior.";
    case "CMS":
      return "Content platform likely driving site publishing workflows.";
    case "Backend":
      return "Server-side runtime or web framework inferred from runtime signals.";
    case "Server":
      return "Edge/web server serving the origin response.";
    case "Hosting":
      return "Deployment platform likely responsible for hosting/runtime.";
    case "Infrastructure":
      return "Network edge/CDN or infrastructure layer detected in request path.";
    case "Analytics":
      return "Tracking instrumentation likely collecting behavioral/event data.";
    case "Payments":
      return "Payment processor/client scripts likely used for checkout/billing.";
    case "Customer Support":
      return "Support/chat tooling likely used for user communication.";
    case "Monitoring":
      return "Observability/error monitoring services likely collecting telemetry.";
    case "Libraries":
      return "General JS libraries detected from shipped client assets.";
    case "Fonts":
      return "Font delivery providers found in loaded style assets.";
    default:
      return "Detected from public client and response signals.";
  }
}

function DomainLogo({ host, size = 18 }: { host: string; size?: number }) {
  const [didFail, setDidFail] = useState(false);
  const fallback = host.replace(/^www\./i, "").charAt(0).toUpperCase() || "?";

  if (didFail) {
    return (
      <div
        className="grid place-items-center rounded-md bg-black/10 text-[10px] font-semibold text-ink/70"
        style={{ width: size, height: size }}
      >
        {fallback}
      </div>
    );
  }

  return (
    <Image
      alt={`${host} logo`}
      className="rounded-md bg-white ring-1 ring-black/10"
      height={size}
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`}
      unoptimized
      width={size}
      onError={() => setDidFail(true)}
    />
  );
}

export default function ResultCard({ result }: ResultCardProps) {
  const groups = groupTechnologiesByCategory(result.technologies);

  const enrichedGroups = useMemo(
    () =>
      groups.map((group) => ({
        ...group,
        items: group.items.map((technology) => ({
          ...technology,
          signalSources: detectSignalSources(technology.evidence),
          interpretation: categoryInterpretation(technology.category)
        }))
      })),
    [groups]
  );

  const technologiesByName = useMemo(() => {
    const map = new Map<string, AnalyzeData["technologies"][number]>();
    for (const technology of result.technologies) {
      map.set(technology.name.toLowerCase(), technology);
    }
    return map;
  }, [result.technologies]);

  const profileEntries = useMemo(
    () => [
      { label: "Builder", value: result.siteProfile.websiteBuilder },
      { label: "CMS", value: result.siteProfile.cms },
      { label: "Framework", value: result.siteProfile.framework },
      { label: "Hosting", value: result.siteProfile.hosting },
      { label: "Commerce", value: result.siteProfile.ecommerce }
    ],
    [
      result.siteProfile.websiteBuilder,
      result.siteProfile.cms,
      result.siteProfile.framework,
      result.siteProfile.hosting,
      result.siteProfile.ecommerce
    ]
  );

  const thirdPartyByHost = useMemo(
    () => new Map(result.thirdParties.map((domain) => [domain.host, domain])),
    [result.thirdParties]
  );

  return (
    <section className="glass-card p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-ink/60">Domain</p>
          <h2 className="text-xl font-bold text-ink">{result.domain}</h2>
          <p className="mt-1 text-xs text-ink/65">Final URL: {result.url}</p>
        </div>
        <p className="text-xs text-ink/60">
          Scanned {new Date(result.scannedAt).toLocaleString()}
        </p>
      </div>

      <div className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
        {metricChip("HTTP", String(result.statusCode))}
        {metricChip("Response", `${result.responseTimeMs} ms`)}
        {metricChip("Transport", result.usesHttps ? "HTTPS" : "HTTP")}
        {metricChip("Redirect", result.redirected ? "Yes" : "No")}
        {metricChip(
          "Security",
          `${result.security.grade} (${result.security.score}/${result.security.maxScore})`
        )}
        {metricChip("Technologies", String(result.technologies.length))}
        {metricChip("Rendered", renderedStatus(result))}
      </div>

      <article className="mb-5 rounded-2xl border border-black/10 bg-white/65 p-4">
        <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">
          Site Profile
        </h3>
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5 text-sm">
          {profileEntries.map((entry) => {
            const baseName = extractBaseTechnologyName(entry.value);
            const technology = baseName ? technologiesByName.get(baseName.toLowerCase()) : null;

            return (
              <div key={entry.label} className="rounded-lg bg-black/5 px-3 py-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink/60">{entry.label}</p>
                <div className="mt-1 flex items-center gap-2">
                  {technology ? <StackIcon icon={technology.icon} name={technology.name} size={18} /> : null}
                  <span className="font-semibold text-ink">{profileValue(entry.value)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mb-2">
          <span
            className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${confidenceStyle[result.siteProfile.confidence]}`}
          >
            Profile confidence: {result.siteProfile.confidence}
          </span>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-xs text-ink/75">
          {result.siteProfile.rationale.map((line, index) => (
            <li key={`profile-rationale-${index}`}>{line}</li>
          ))}
        </ul>
      </article>

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-black/10 bg-white/65 p-4">
          <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">Page Signals</h3>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wide text-ink/55">Title</dt>
              <dd className="font-medium text-ink">{shorten(result.page.title)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wide text-ink/55">Description</dt>
              <dd className="text-ink/80">{shorten(result.page.description, 180)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wide text-ink/55">Canonical</dt>
              <dd className="text-ink/80">{shorten(result.page.canonicalUrl, 90)}</dd>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-wide text-ink/55">Language</dt>
                <dd className="text-ink/80">{result.page.language}</dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase tracking-wide text-ink/55">Generator</dt>
                <dd className="text-ink/80">{shorten(result.page.generator, 40)}</dd>
              </div>
            </div>
          </dl>
          {result.renderedScan.reason ? (
            <p className="mt-3 text-xs text-ink/65">
              Rendered note: {shorten(result.renderedScan.reason, 140)}
            </p>
          ) : null}
        </article>

        <article className="rounded-2xl border border-black/10 bg-white/65 p-4">
          <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">Asset Footprint</h3>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <p className="rounded-lg bg-black/5 px-2 py-1">Scripts: {result.assets.scriptCount}</p>
            <p className="rounded-lg bg-black/5 px-2 py-1">
              External scripts: {result.assets.externalScriptCount}
            </p>
            <p className="rounded-lg bg-black/5 px-2 py-1">
              Inline scripts: {result.assets.inlineScriptCount}
            </p>
            <p className="rounded-lg bg-black/5 px-2 py-1">Stylesheets: {result.assets.stylesheetCount}</p>
            <p className="rounded-lg bg-black/5 px-2 py-1">
              External styles: {result.assets.externalStylesheetCount}
            </p>
            <p className="rounded-lg bg-black/5 px-2 py-1">Iframes: {result.assets.iframeCount}</p>
            <p className="rounded-lg bg-black/5 px-2 py-1">Images: {result.assets.imageCount}</p>
            <p className="rounded-lg bg-black/5 px-2 py-1">Content-Type: {shorten(result.contentType, 26)}</p>
          </div>
          <p className="mt-2 text-xs text-ink/65">
            Rendered scripts/styles: {result.renderedScan.scriptCount}/{result.renderedScan.stylesheetCount}, requests:{" "}
            {result.renderedScan.requestCount}
          </p>
          {result.assets.scriptHosts.length > 0 ? (
            <div className="mt-3">
              <p className="mb-2 text-[11px] font-mono uppercase tracking-wide text-ink/55">
                Top Script Hosts
              </p>
              <ul className="space-y-1 text-sm text-ink/80">
                {result.assets.scriptHosts.map((host) => {
                  const thirdParty = thirdPartyByHost.get(host.host);
                  const categoryIcon = thirdParty
                    ? thirdPartyCategoryIcons[thirdParty.category]
                    : undefined;

                  return (
                    <li key={host.host} className="flex items-center justify-between gap-2 rounded-lg bg-black/5 px-2 py-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <DomainLogo host={host.host} />
                        <span className="truncate">{host.host}</span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] text-ink/65">
                        {categoryIcon && thirdParty ? (
                          <StackIcon icon={categoryIcon} name={thirdParty.category} size={14} />
                        ) : null}
                        <span>{thirdParty?.category ?? "Other"}</span>
                        <span>({host.count})</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </article>
      </div>

      {result.thirdParties.length > 0 ? (
        <article className="mb-5 rounded-2xl border border-black/10 bg-white/65 p-4">
          <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">
            Third-Party Domain Map
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {result.thirdParties.map((domain) => {
              const categoryIcon = thirdPartyCategoryIcons[domain.category];

              return (
                <div key={domain.host} className="rounded-xl border border-black/10 bg-white px-3 py-2">
                  <div className="flex items-center gap-2">
                    <DomainLogo host={domain.host} size={20} />
                    <p className="truncate text-xs font-semibold text-ink">{domain.host}</p>
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-ink/65">
                    {categoryIcon ? <StackIcon icon={categoryIcon} name={domain.category} size={14} /> : null}
                    <span>{domain.category}</span>
                  </div>
                  <p className="text-[11px] text-ink/65">Seen {domain.count}x</p>
                </div>
              );
            })}
          </div>
        </article>
      ) : null}

      <article className="mb-5 rounded-2xl border border-black/10 bg-white/65 p-4">
        <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">Security Headers</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {result.security.headers.map((header) => (
            <div key={header.name} className="rounded-xl border border-black/10 bg-white px-3 py-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full ${
                    header.present ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                <p className="text-[11px] font-semibold text-ink">{header.label}</p>
              </div>
              <p className="text-[10px] text-ink/65">{header.description}</p>
              <p
                className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  header.present ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                }`}
              >
                {header.present ? "Present" : "Missing"}
              </p>
            </div>
          ))}
        </div>
      </article>

      {result.headers.length > 0 ? (
        <article className="mb-5 rounded-2xl border border-black/10 bg-white/65 p-4">
          <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">Header Snapshot</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {result.headers.map((header) => (
              <div key={header.name} className="rounded-lg bg-black/5 px-3 py-2 text-sm">
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink/60">
                  {header.name}
                </span>
                <p className="mt-1 font-medium text-ink">{shorten(header.value, 90)}</p>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      {enrichedGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 bg-white/40 p-5 text-sm text-ink/70">
          No technology signatures were detected for this page.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {enrichedGroups.map((group) => (
            <article
              key={group.category}
              className="rounded-2xl border border-black/10 bg-white/65 p-4"
            >
              <h3 className="mb-3 text-xs font-mono uppercase tracking-wider text-ink/60">
                {group.category}
              </h3>
              <ul className="space-y-3">
                {group.items.map((technology) => (
                  <li key={`${technology.category}-${technology.name}`}>
                    <div className="rounded-xl border border-black/10 bg-white/80 p-3">
                      <div className="flex items-start gap-3">
                        <StackIcon icon={technology.icon} name={technology.name} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{technology.name}</span>
                            {technology.version ? (
                              <span className="rounded-full bg-sky/20 px-2 py-0.5 text-[10px] font-semibold text-sky-900">
                                v{technology.version}
                              </span>
                            ) : (
                              <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-semibold text-ink/60">
                                version unknown
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${confidenceStyle[technology.confidence]}`}
                            >
                              {technology.confidence}
                            </span>
                          </div>

                          <div className="mt-2 grid gap-1 text-[11px] text-ink/70 sm:grid-cols-3">
                            <p>Confidence score: {confidenceScore[technology.confidence]}/100</p>
                            <p>Signals: {technology.evidence.length}</p>
                            <p>{confidenceRisk[technology.confidence]}</p>
                          </div>

                          <div className="mt-2 flex flex-wrap gap-1">
                            {technology.signalSources.map((source) => (
                              <span
                                key={`${technology.name}-${source}`}
                                className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-semibold text-ink/70"
                              >
                                {source}
                              </span>
                            ))}
                          </div>

                          {technology.evidence.length > 0 ? (
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-ink/75">
                              {technology.evidence.map((item, index) => (
                                <li key={`${technology.name}-evidence-${index}`}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <p className="mt-2 text-xs text-ink/70">
                              No explicit evidence captured, inferred heuristically.
                            </p>
                          )}

                          <p className="mt-2 text-[11px] text-ink/65">{technology.interpretation}</p>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
