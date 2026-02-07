import * as cheerio from "cheerio";

import {
  AnalyzeData,
  DetectionConfidence,
  HeaderPreview,
  SecurityHeader,
  Technology,
  TechnologyCategory
} from "@/lib/types";
import { asHttpUrl } from "@/lib/utils";

type DetectionContext = {
  initialUrl: string;
  domain: string;
  finalUrl: string;
  statusCode: number;
  responseTimeMs: number;
  headers: Record<string, string>;
  headerNamesLower: string;
  htmlLower: string;
  scripts: string[];
  scriptsLowerJoined: string;
  stylesheets: string[];
  stylesheetsLowerJoined: string;
  metaGenerator: string;
};

type Rule = {
  name: string;
  category: TechnologyCategory;
  icon: string;
  match: (context: DetectionContext) => string[];
};

type RenderedSnapshot = {
  status: "success" | "failed" | "skipped";
  reason: string | null;
  durationMs: number | null;
  finalUrl: string | null;
  html: string;
  scripts: string[];
  stylesheets: string[];
  requestHosts: string[];
  requestCount: number;
};

type ThirdPartyCategory = AnalyzeData["thirdParties"][number]["category"];

const REQUEST_TIMEOUT_MS = 6500;
const RENDER_SCAN_TIMEOUT_MS = 5200;

const SECURITY_HEADER_CATALOG: Array<{
  name: string;
  label: string;
  description: string;
}> = [
  {
    name: "strict-transport-security",
    label: "HSTS",
    description: "Forces HTTPS for future requests."
  },
  {
    name: "content-security-policy",
    label: "CSP",
    description: "Restricts which resources/scripts can execute."
  },
  {
    name: "x-frame-options",
    label: "X-Frame-Options",
    description: "Helps prevent clickjacking via framing."
  },
  {
    name: "x-content-type-options",
    label: "X-Content-Type-Options",
    description: "Disables MIME-type sniffing."
  },
  {
    name: "referrer-policy",
    label: "Referrer-Policy",
    description: "Controls which referrer data is sent."
  },
  {
    name: "permissions-policy",
    label: "Permissions-Policy",
    description: "Restricts browser APIs like camera/mic."
  },
  {
    name: "cross-origin-opener-policy",
    label: "COOP",
    description: "Improves cross-origin browsing isolation."
  },
  {
    name: "cross-origin-resource-policy",
    label: "CORP",
    description: "Protects cross-origin resource loading."
  }
];

const HEADER_PREVIEW_KEYS = [
  "server",
  "x-powered-by",
  "content-type",
  "cache-control",
  "content-length",
  "content-encoding",
  "cf-cache-status",
  "x-cache",
  "x-vercel-id",
  "set-cookie"
];

const THIRD_PARTY_CLASSIFIERS: Array<{
  category: ThirdPartyCategory;
  patterns: string[];
}> = [
  {
    category: "Tag Manager",
    patterns: ["googletagmanager", "tagmanager", "tealium", "segment"]
  },
  {
    category: "Analytics",
    patterns: [
      "google-analytics",
      "analytics.google",
      "mixpanel",
      "plausible",
      "hotjar",
      "matomo",
      "amplitude",
      "heap",
      "segment",
      "clarity.ms"
    ]
  },
  {
    category: "Ads",
    patterns: [
      "doubleclick",
      "googlesyndication",
      "adservice",
      "facebook.net",
      "taboola",
      "outbrain",
      "adnxs"
    ]
  },
  {
    category: "Payments",
    patterns: ["stripe", "paypal", "paddle", "braintree", "adyen", "checkout.com"]
  },
  {
    category: "Support",
    patterns: ["intercom", "zendesk", "crisp", "helpscout", "drift", "freshchat"]
  },
  {
    category: "Monitoring",
    patterns: ["sentry", "datadog", "newrelic", "bugsnag", "rollbar", "logrocket"]
  },
  {
    category: "Video",
    patterns: ["youtube", "youtu.be", "vimeo", "wistia", "mux", "brightcove"]
  },
  {
    category: "Social",
    patterns: ["facebook", "twitter", "x.com", "linkedin", "instagram", "tiktok"]
  },
  {
    category: "CDN/Assets",
    patterns: [
      "cloudfront",
      "cloudflare",
      "fastly",
      "akamai",
      "jsdelivr",
      "unpkg",
      "cdnjs",
      "googleapis",
      "gstatic",
      "fonts.gstatic",
      "fonts.googleapis",
      "bootstrapcdn",
      "imgix"
    ]
  }
];

function includesAny(haystack: string, needles: string[]): boolean {
  const normalized = haystack.toLowerCase();
  return needles.some((needle) => normalized.includes(needle.toLowerCase()));
}

function getHeader(headers: Record<string, string>, headerName: string): string {
  return headers[headerName.toLowerCase()] ?? "";
}

function mapHeaders(headers: Headers): Record<string, string> {
  const mapped: Record<string, string> = {};
  headers.forEach((value, key) => {
    mapped[key.toLowerCase()] = value;
  });
  return mapped;
}

function absoluteHost(urlLike: string, baseUrl: string): string | null {
  try {
    return new URL(urlLike, baseUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function countHosts(hosts: string[], limit = 8): Array<{ host: string; count: number }> {
  const counts = new Map<string, number>();

  for (const host of hosts) {
    if (!host) {
      continue;
    }

    counts.set(host, (counts.get(host) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([host, count]) => ({ host, count }))
    .sort((a, b) => b.count - a.count || a.host.localeCompare(b.host))
    .slice(0, limit);
}

function dedupeTechnologies(items: Technology[]): Technology[] {
  const seen = new Set<string>();
  const unique: Technology[] = [];

  for (const item of items) {
    const key = `${item.category}:${item.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }

  return unique;
}

function confidenceFromEvidence(evidence: string[]): DetectionConfidence {
  if (evidence.length >= 3) {
    return "high";
  }

  if (evidence.length === 2) {
    return "medium";
  }

  return "low";
}

const DETECTION_CONFIDENCE_RANK: Record<DetectionConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1
};

function compareTechnologies(a: Technology, b: Technology): number {
  const confidenceCompare =
    DETECTION_CONFIDENCE_RANK[b.confidence] - DETECTION_CONFIDENCE_RANK[a.confidence];
  if (confidenceCompare !== 0) {
    return confidenceCompare;
  }

  if (b.evidence.length !== a.evidence.length) {
    return b.evidence.length - a.evidence.length;
  }

  return a.name.localeCompare(b.name);
}

function pickBestTechnology(
  technologies: Technology[],
  predicate: (technology: Technology) => boolean
): Technology | null {
  const candidates = technologies.filter(predicate).sort(compareTechnologies);
  return candidates[0] ?? null;
}

function pickBestByNames(technologies: Technology[], names: string[]): Technology | null {
  const normalized = new Set(names.map((name) => name.toLowerCase()));
  return pickBestTechnology(technologies, (technology) =>
    normalized.has(technology.name.toLowerCase())
  );
}

function maxConfidence(items: Array<Technology | null>): DetectionConfidence {
  const best = items
    .filter((item): item is Technology => item !== null)
    .sort(compareTechnologies)[0];

  return best?.confidence ?? "low";
}

function buildSiteProfile(technologies: Technology[]): AnalyzeData["siteProfile"] {
  const builderTech = pickBestByNames(technologies, [
    "Webflow",
    "Wix",
    "Squarespace",
    "Shopify",
    "WordPress",
    "Ghost",
    "Drupal"
  ]);
  const cmsTech = pickBestTechnology(technologies, (technology) => technology.category === "CMS");
  const frameworkTech = pickBestTechnology(
    technologies,
    (technology) => technology.category === "Framework"
  );
  const hostingTech = pickBestTechnology(
    technologies,
    (technology) =>
      technology.category === "Hosting" || technology.category === "Infrastructure"
  );
  const ecommerceTech = pickBestByNames(technologies, [
    "Shopify",
    "Stripe",
    "Paddle",
    "PayPal"
  ]);

  const rationale: string[] = [];
  if (builderTech) {
    rationale.push(
      `Builder likely ${builderTech.name} based on detected signals (${builderTech.evidence[0] ?? "technology markers"}).`
    );
  } else if (frameworkTech) {
    rationale.push(`No explicit site builder marker; likely custom build on ${frameworkTech.name}.`);
  } else {
    rationale.push("No strong builder signal detected from public page signatures.");
  }

  if (hostingTech) {
    rationale.push(
      `Hosting/edge inference: ${hostingTech.name} (${hostingTech.evidence[0] ?? "header/network evidence"}).`
    );
  }

  if (ecommerceTech) {
    rationale.push(
      `Commerce stack signal: ${ecommerceTech.name} (${ecommerceTech.evidence[0] ?? "payment scripts/endpoints"}).`
    );
  }

  return {
    websiteBuilder:
      builderTech?.name ??
      cmsTech?.name ??
      (frameworkTech ? `${frameworkTech.name} (custom stack)` : null),
    cms: cmsTech?.name ?? null,
    framework: frameworkTech?.name ?? null,
    hosting: hostingTech?.name ?? null,
    ecommerce: ecommerceTech?.name ?? null,
    confidence: maxConfidence([builderTech, cmsTech, frameworkTech, hostingTech, ecommerceTech]),
    rationale
  };
}

function securityGrade(score: number, maxScore: number): "A" | "B" | "C" | "D" | "F" {
  const ratio = maxScore === 0 ? 0 : score / maxScore;

  if (ratio >= 0.875) {
    return "A";
  }

  if (ratio >= 0.75) {
    return "B";
  }

  if (ratio >= 0.625) {
    return "C";
  }

  if (ratio >= 0.5) {
    return "D";
  }

  return "F";
}

function registrableLike(host: string): string {
  const parts = host.toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) {
    return parts.join(".");
  }

  return parts.slice(-2).join(".");
}

function isLikelyFirstParty(host: string, firstPartyHost: string): boolean {
  return registrableLike(host) === registrableLike(firstPartyHost);
}

function classifyThirdPartyHost(host: string): ThirdPartyCategory {
  for (const classifier of THIRD_PARTY_CLASSIFIERS) {
    if (classifier.patterns.some((pattern) => host.includes(pattern))) {
      return classifier.category;
    }
  }

  return "Unknown";
}

function buildThirdPartyReport(hosts: string[], firstPartyHost: string): AnalyzeData["thirdParties"] {
  const map = new Map<string, { count: number; category: ThirdPartyCategory }>();

  for (const rawHost of hosts) {
    const host = rawHost.toLowerCase();
    if (!host || isLikelyFirstParty(host, firstPartyHost)) {
      continue;
    }

    const current = map.get(host);
    if (current) {
      current.count += 1;
      continue;
    }

    map.set(host, {
      count: 1,
      category: classifyThirdPartyHost(host)
    });
  }

  return [...map.entries()]
    .map(([host, value]) => ({
      host,
      category: value.category,
      count: value.count
    }))
    .sort((a, b) => b.count - a.count || a.host.localeCompare(b.host))
    .slice(0, 20);
}

function cleanVersion(rawVersion: string | null | undefined): string | null {
  if (!rawVersion) {
    return null;
  }

  const normalized = rawVersion.trim().replace(/^[vV]/, "").replace(/[^0-9A-Za-z.+-]/g, "");
  if (!normalized || normalized.length > 24) {
    return null;
  }

  return normalized;
}

function firstMatchVersion(patterns: RegExp[], haystacks: string[]): string | null {
  for (const haystack of haystacks) {
    for (const pattern of patterns) {
      const match = haystack.match(pattern);
      const cleaned = cleanVersion(match?.[1]);
      if (cleaned) {
        return cleaned;
      }
    }
  }

  return null;
}

function inferTechnologyVersion(name: string, context: DetectionContext): string | null {
  const scriptsBlob = context.scripts.join("\n");
  const styleBlob = context.stylesheets.join("\n");
  const htmlBlob = context.htmlLower;
  const generator = context.metaGenerator;
  const headersBlob = Object.values(context.headers).join("\n");

  const commonHaystacks = [scriptsBlob, styleBlob, htmlBlob, generator, headersBlob];

  switch (name) {
    case "WordPress":
      return firstMatchVersion(
        [/wordpress\s*([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i, /wp-includes[^\n]*([0-9]+\.[0-9]+(?:\.[0-9]+)?)/i],
        [generator, htmlBlob]
      );
    case "React":
      return firstMatchVersion([/react(?:-dom)?(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Next.js":
      return firstMatchVersion([/next(?:\.js)?(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Vue.js":
      return firstMatchVersion([/vue(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Nuxt.js":
      return firstMatchVersion([/nuxt(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Angular":
      return firstMatchVersion([/angular(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Tailwind CSS":
      return firstMatchVersion([/tailwind(?:css)?(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Bootstrap":
      return firstMatchVersion([/bootstrap(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "jQuery":
      return firstMatchVersion([/jquery(?:[-_.]|@)?([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Lodash":
      return firstMatchVersion([/lodash(?:[-_.]|@)?([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "GSAP":
      return firstMatchVersion([/gsap(?:@|[-_/])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Sentry":
      return firstMatchVersion([/sentry(?:[-_/@])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    case "Datadog":
      return firstMatchVersion([/datadog(?:[-_/@])([0-9]+\.[0-9]+\.[0-9]+)/i], commonHaystacks);
    default:
      return null;
  }
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent": "StackDetectorBot/1.0 (+https://realityshifting.tech)"
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runRenderedScan(url: string): Promise<RenderedSnapshot> {
  if (process.env.STACK_DETECTOR_RENDER_SCAN === "0") {
    return {
      status: "skipped",
      reason: "Rendered scan disabled via STACK_DETECTOR_RENDER_SCAN=0.",
      durationMs: null,
      finalUrl: null,
      html: "",
      scripts: [],
      stylesheets: [],
      requestHosts: [],
      requestCount: 0
    };
  }

  const started = Date.now();
  let playwright: typeof import("playwright");

  try {
    playwright = await import("playwright");
  } catch {
    return {
      status: "skipped",
      reason: "Playwright package is not available.",
      durationMs: Date.now() - started,
      finalUrl: null,
      html: "",
      scripts: [],
      stylesheets: [],
      requestHosts: [],
      requestCount: 0
    };
  }

  let browser: import("playwright").Browser | null = null;
  let context: import("playwright").BrowserContext | null = null;
  let page: import("playwright").Page | null = null;

  const requestHosts: string[] = [];
  let requestCount = 0;

  try {
    browser = await playwright.chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"]
    });

    context = await browser.newContext({
      ignoreHTTPSErrors: true,
      userAgent: "StackDetectorBot/1.0 (+https://realityshifting.tech)"
    });

    page = await context.newPage();
    page.setDefaultNavigationTimeout(RENDER_SCAN_TIMEOUT_MS);
    page.setDefaultTimeout(RENDER_SCAN_TIMEOUT_MS);

    page.on("request", (request) => {
      requestCount += 1;
      const host = absoluteHost(request.url(), url);
      if (host) {
        requestHosts.push(host);
      }
    });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);

    const extracted = await page.evaluate(() => {
      const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]"))
        .map((script) => script.src || "")
        .filter(Boolean);
      const stylesheets = Array.from(
        document.querySelectorAll<HTMLLinkElement>("link[rel*='stylesheet'][href]")
      )
        .map((stylesheet) => stylesheet.href || "")
        .filter(Boolean);

      return {
        html: document.documentElement?.outerHTML ?? "",
        scripts,
        stylesheets
      };
    });

    return {
      status: "success",
      reason: null,
      durationMs: Date.now() - started,
      finalUrl: page.url(),
      html: extracted.html,
      scripts: extracted.scripts,
      stylesheets: extracted.stylesheets,
      requestHosts,
      requestCount
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Rendered scan failed.";
    const lowered = message.toLowerCase();

    return {
      status:
        lowered.includes("executable") || lowered.includes("browser") ? "skipped" : "failed",
      reason: message,
      durationMs: Date.now() - started,
      finalUrl: null,
      html: "",
      scripts: [],
      stylesheets: [],
      requestHosts,
      requestCount
    };
  } finally {
    await page?.close().catch(() => undefined);
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }
}

const rules: Rule[] = [
  {
    name: "Next.js",
    category: "Framework",
    icon: "nextdotjs",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(c.htmlLower, ["__next_data__", "/_next/static/"])) {
        evidence.push("Next runtime markers in HTML.");
      }
      if (includesAny(getHeader(c.headers, "x-powered-by"), ["next.js"])) {
        evidence.push("`x-powered-by` references Next.js.");
      }
      return evidence;
    }
  },
  {
    name: "React",
    category: "Framework",
    icon: "react",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(c.htmlLower, ["data-reactroot", "reactdom"])) {
        evidence.push("React DOM markers found in HTML.");
      }
      if (includesAny(c.scriptsLowerJoined, ["react", "react-dom"])) {
        evidence.push("Script URLs include React packages.");
      }
      return evidence;
    }
  },
  {
    name: "Vue.js",
    category: "Framework",
    icon: "vuedotjs",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(c.htmlLower, ["data-v-", "__vue__"])) {
        evidence.push("Vue template markers present.");
      }
      if (includesAny(c.scriptsLowerJoined, ["vue", "vue.runtime"])) {
        evidence.push("Script URLs reference Vue runtime.");
      }
      return evidence;
    }
  },
  {
    name: "Nuxt.js",
    category: "Framework",
    icon: "nuxtdotjs",
    match: (c) =>
      includesAny(c.htmlLower, ["__nuxt", "nuxt"]) ? ["Nuxt identifiers found in HTML."] : []
  },
  {
    name: "SvelteKit",
    category: "Framework",
    icon: "svelte",
    match: (c) =>
      includesAny(c.htmlLower, ["sveltekit", "__svelte"]) ? ["SvelteKit markers found."] : []
  },
  {
    name: "Angular",
    category: "Framework",
    icon: "angular",
    match: (c) =>
      includesAny(c.htmlLower, ["ng-version", "angular.min.js"])
        ? ["Angular attributes/scripts detected."]
        : []
  },
  {
    name: "Astro",
    category: "Framework",
    icon: "astrodotbuild",
    match: (c) =>
      includesAny(c.htmlLower, ["astro-island", "_astro/"])
        ? ["Astro island/build markers found."]
        : []
  },
  {
    name: "Remix",
    category: "Framework",
    icon: "remix",
    match: (c) =>
      includesAny(c.htmlLower, ["__remix_context", "remix.run"])
        ? ["Remix runtime markers found."]
        : []
  },
  {
    name: "Gatsby",
    category: "Framework",
    icon: "gatsby",
    match: (c) =>
      includesAny(c.htmlLower, ["___gatsby", "gatsby-browser"])
        ? ["Gatsby bootstrap markers found."]
        : []
  },
  {
    name: "Tailwind CSS",
    category: "UI",
    icon: "tailwindcss",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(c.htmlLower, ["--tw-", "tailwindcss"])) {
        evidence.push("Tailwind utility variable patterns present.");
      }
      if (includesAny(c.stylesheetsLowerJoined, ["tailwind"])) {
        evidence.push("Stylesheets reference Tailwind assets.");
      }
      return evidence;
    }
  },
  {
    name: "Bootstrap",
    category: "UI",
    icon: "bootstrap",
    match: (c) =>
      includesAny(c.htmlLower, ["bootstrap", "btn-primary", "container-fluid"])
        ? ["Bootstrap class/script signatures detected."]
        : []
  },
  {
    name: "Material UI",
    category: "UI",
    icon: "mui",
    match: (c) =>
      includesAny(c.htmlLower, ["mui-", "material-ui"]) ||
      includesAny(c.scriptsLowerJoined, ["@mui", "material-ui"])
        ? ["MUI selectors/packages detected."]
        : []
  },
  {
    name: "Chakra UI",
    category: "UI",
    icon: "chakraui",
    match: (c) =>
      includesAny(c.htmlLower, ["chakra-"]) || includesAny(c.scriptsLowerJoined, ["@chakra-ui"])
        ? ["Chakra UI naming patterns detected."]
        : []
  },
  {
    name: "Shopify",
    category: "CMS",
    icon: "shopify",
    match: (c) =>
      includesAny(c.htmlLower, ["cdn.shopify.com", "shopify.theme", "shopify-section"])
        ? ["Shopify assets/objects found."]
        : []
  },
  {
    name: "WordPress",
    category: "CMS",
    icon: "wordpress",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(c.metaGenerator, ["wordpress"])) {
        evidence.push("Meta generator references WordPress.");
      }
      if (includesAny(c.htmlLower, ["/wp-content/", "/wp-includes/"])) {
        evidence.push("WordPress asset paths detected.");
      }
      return evidence;
    }
  },
  {
    name: "Webflow",
    category: "CMS",
    icon: "webflow",
    match: (c) =>
      includesAny(c.htmlLower, ["w-webflow-badge", "webflow"])
        ? ["Webflow-specific markup found."]
        : []
  },
  {
    name: "Wix",
    category: "CMS",
    icon: "wix",
    match: (c) =>
      includesAny(c.htmlLower, ["wixstatic", "wix.com"])
        ? ["Wix domains/assets detected."]
        : []
  },
  {
    name: "Squarespace",
    category: "CMS",
    icon: "squarespace",
    match: (c) =>
      includesAny(c.htmlLower, ["static.squarespace", "squarespace"])
        ? ["Squarespace assets/scripts detected."]
        : []
  },
  {
    name: "Ghost",
    category: "CMS",
    icon: "ghost",
    match: (c) =>
      includesAny(c.metaGenerator, ["ghost"]) || includesAny(c.htmlLower, ["ghost-sdk", "ghost.io"])
        ? ["Ghost signatures found."]
        : []
  },
  {
    name: "Drupal",
    category: "CMS",
    icon: "drupal",
    match: (c) =>
      includesAny(c.htmlLower, ["/sites/default/files/", "drupal-settings-json"])
        ? ["Drupal asset/config markers found."]
        : []
  },
  {
    name: "Node.js",
    category: "Backend",
    icon: "nodedotjs",
    match: (c) => {
      const poweredBy = getHeader(c.headers, "x-powered-by");
      const evidence: string[] = [];
      if (includesAny(poweredBy, ["node", "express", "next.js"])) {
        evidence.push("`x-powered-by` indicates Node-based runtime.");
      }
      if (includesAny(getHeader(c.headers, "server"), ["node"])) {
        evidence.push("`server` header includes Node markers.");
      }
      return evidence;
    }
  },
  {
    name: "PHP",
    category: "Backend",
    icon: "php",
    match: (c) =>
      includesAny(getHeader(c.headers, "x-powered-by"), ["php"]) ? ["`x-powered-by` reports PHP."] : []
  },
  {
    name: "Laravel",
    category: "Backend",
    icon: "laravel",
    match: (c) =>
      includesAny(c.htmlLower, ["laravel", "csrf-token"]) ||
      includesAny(getHeader(c.headers, "set-cookie"), ["laravel_session"])
        ? ["Laravel conventions/cookies detected."]
        : []
  },
  {
    name: "Django",
    category: "Backend",
    icon: "django",
    match: (c) =>
      includesAny(getHeader(c.headers, "set-cookie"), ["csrftoken", "sessionid"]) ||
      includesAny(c.htmlLower, ["csrfmiddlewaretoken"])
        ? ["Django CSRF/session signatures detected."]
        : []
  },
  {
    name: "Ruby on Rails",
    category: "Backend",
    icon: "rubyonrails",
    match: (c) =>
      includesAny(getHeader(c.headers, "set-cookie"), ["_session="]) ||
      includesAny(c.htmlLower, ["rails-ujs", "actioncable"])
        ? ["Rails script/session patterns detected."]
        : []
  },
  {
    name: "Nginx",
    category: "Server",
    icon: "nginx",
    match: (c) =>
      includesAny(getHeader(c.headers, "server"), ["nginx"]) ? ["`server` header reports nginx."] : []
  },
  {
    name: "Apache",
    category: "Server",
    icon: "apache",
    match: (c) =>
      includesAny(getHeader(c.headers, "server"), ["apache"]) ? ["`server` header reports Apache."] : []
  },
  {
    name: "IIS",
    category: "Server",
    icon: "microsoft",
    match: (c) =>
      includesAny(getHeader(c.headers, "server"), ["iis"]) ? ["`server` header reports IIS."] : []
  },
  {
    name: "Vercel",
    category: "Hosting",
    icon: "vercel",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(getHeader(c.headers, "server"), ["vercel"])) {
        evidence.push("`server` header references Vercel.");
      }
      if (includesAny(c.headerNamesLower, ["x-vercel-id", "x-vercel-cache"])) {
        evidence.push("Vercel-specific response headers detected.");
      }
      return evidence;
    }
  },
  {
    name: "Netlify",
    category: "Hosting",
    icon: "netlify",
    match: (c) =>
      includesAny(c.headerNamesLower, ["x-nf-request-id", "netlify"]) ? ["Netlify headers detected."] : []
  },
  {
    name: "Cloudflare",
    category: "Infrastructure",
    icon: "cloudflare",
    match: (c) => {
      const evidence: string[] = [];
      if (includesAny(getHeader(c.headers, "server"), ["cloudflare"])) {
        evidence.push("`server` header references Cloudflare.");
      }
      if (includesAny(c.headerNamesLower, ["cf-ray", "cf-cache-status"])) {
        evidence.push("Cloudflare response headers present.");
      }
      return evidence;
    }
  },
  {
    name: "Amazon CloudFront",
    category: "Infrastructure",
    icon: "amazoncloudfront",
    match: (c) =>
      includesAny(c.headerNamesLower, ["x-amz-cf-id", "x-amz-cf-pop"]) ||
      includesAny(getHeader(c.headers, "server"), ["cloudfront"])
        ? ["CloudFront edge headers detected."]
        : []
  },
  {
    name: "Fastly",
    category: "Infrastructure",
    icon: "fastly",
    match: (c) =>
      includesAny(c.headerNamesLower, ["x-served-by", "fastly"])
        ? ["Fastly cache headers detected."]
        : []
  },
  {
    name: "Google Analytics",
    category: "Analytics",
    icon: "googleanalytics",
    match: (c) =>
      includesAny(c.htmlLower, ["google-analytics.com", "gtag(", "ga("])
        ? ["Google Analytics scripts/events detected."]
        : []
  },
  {
    name: "Google Tag Manager",
    category: "Analytics",
    icon: "googletagmanager",
    match: (c) =>
      includesAny(c.htmlLower, ["googletagmanager.com", "gtm.js"])
        ? ["GTM container script detected."]
        : []
  },
  {
    name: "Segment",
    category: "Analytics",
    icon: "segment",
    match: (c) =>
      includesAny(c.htmlLower, ["cdn.segment.com", "segment.io"])
        ? ["Segment analytics endpoints detected."]
        : []
  },
  {
    name: "Hotjar",
    category: "Analytics",
    icon: "hotjar",
    match: (c) =>
      includesAny(c.htmlLower, ["hotjar", "hjsettings"]) ? ["Hotjar initialization markers found."] : []
  },
  {
    name: "Plausible",
    category: "Analytics",
    icon: "plausibleanalytics",
    match: (c) =>
      includesAny(c.htmlLower, ["plausible.io/js/script", "data-domain="])
        ? ["Plausible tracking script detected."]
        : []
  },
  {
    name: "Matomo",
    category: "Analytics",
    icon: "matomo",
    match: (c) =>
      includesAny(c.htmlLower, ["matomo", "_paq.push"]) ? ["Matomo analytics snippet detected."] : []
  },
  {
    name: "Stripe",
    category: "Payments",
    icon: "stripe",
    match: (c) =>
      includesAny(c.htmlLower, ["js.stripe.com", "stripe.com"])
        ? ["Stripe JS/payment endpoints found."]
        : []
  },
  {
    name: "PayPal",
    category: "Payments",
    icon: "paypal",
    match: (c) =>
      includesAny(c.htmlLower, ["paypal.com/sdk/js", "paypalobjects.com"])
        ? ["PayPal checkout scripts detected."]
        : []
  },
  {
    name: "Paddle",
    category: "Payments",
    icon: "paddle",
    match: (c) =>
      includesAny(c.htmlLower, ["cdn.paddle.com", "paddle.js"])
        ? ["Paddle billing scripts detected."]
        : []
  },
  {
    name: "Intercom",
    category: "Customer Support",
    icon: "intercom",
    match: (c) =>
      includesAny(c.htmlLower, ["intercom", "widget.intercom.io"])
        ? ["Intercom widget signatures detected."]
        : []
  },
  {
    name: "Zendesk",
    category: "Customer Support",
    icon: "zendesk",
    match: (c) =>
      includesAny(c.htmlLower, ["zendesk", "zdassets"])
        ? ["Zendesk widget assets detected."]
        : []
  },
  {
    name: "Crisp",
    category: "Customer Support",
    icon: "crisp",
    match: (c) =>
      includesAny(c.htmlLower, ["crisp.chat", "$crisp"]) ? ["Crisp chat snippet detected."] : []
  },
  {
    name: "Sentry",
    category: "Monitoring",
    icon: "sentry",
    match: (c) =>
      includesAny(c.htmlLower, ["sentry", "sentry.io"])
        ? ["Sentry client endpoints detected."]
        : []
  },
  {
    name: "Datadog",
    category: "Monitoring",
    icon: "datadog",
    match: (c) =>
      includesAny(c.htmlLower, ["datadoghq", "dd_rum"])
        ? ["Datadog RUM/APM scripts detected."]
        : []
  },
  {
    name: "New Relic",
    category: "Monitoring",
    icon: "newrelic",
    match: (c) =>
      includesAny(c.htmlLower, ["newrelic", "nr-data"])
        ? ["New Relic instrumentation markers found."]
        : []
  },
  {
    name: "jQuery",
    category: "Libraries",
    icon: "jquery",
    match: (c) =>
      includesAny(c.htmlLower, ["jquery", "$.fn"]) ? ["jQuery namespace/signature detected."] : []
  },
  {
    name: "Framer Motion",
    category: "Libraries",
    icon: "framer",
    match: (c) =>
      includesAny(c.scriptsLowerJoined, ["framer-motion"])
        ? ["Framer Motion package script detected."]
        : []
  },
  {
    name: "GSAP",
    category: "Libraries",
    icon: "greensock",
    match: (c) =>
      includesAny(c.htmlLower, ["gsap", "greensock"]) ? ["GSAP animation script detected."] : []
  },
  {
    name: "Lodash",
    category: "Libraries",
    icon: "lodash",
    match: (c) =>
      includesAny(c.htmlLower, ["lodash", "_.debounce", "_.throttle"])
        ? ["Lodash utility references detected."]
        : []
  },
  {
    name: "Google Fonts",
    category: "Fonts",
    icon: "googlefonts",
    match: (c) =>
      includesAny(c.htmlLower, ["fonts.googleapis.com", "fonts.gstatic.com"])
        ? ["Google Fonts endpoints detected."]
        : []
  },
  {
    name: "Adobe Fonts",
    category: "Fonts",
    icon: "adobefonts",
    match: (c) =>
      includesAny(c.htmlLower, ["use.typekit.net", "typekit"])
        ? ["Adobe Fonts (Typekit) detected."]
        : []
  }
];

export async function analyzeWebsite(rawUrl: string): Promise<AnalyzeData> {
  const initialUrl = asHttpUrl(rawUrl);

  const startedAt = Date.now();
  const response = await fetchWithTimeout(initialUrl);
  const responseTimeMs = Date.now() - startedAt;

  if (!response.ok) {
    throw new Error(`Target site responded with ${response.status}.`);
  }

  const html = await response.text();
  const htmlLower = html.toLowerCase();
  const headers = mapHeaders(response.headers);

  const staticDocument = cheerio.load(html);
  const staticScripts = staticDocument("script[src]")
    .map((_, element) => staticDocument(element).attr("src") ?? "")
    .get()
    .filter(Boolean);
  const staticStylesheets = staticDocument("link[rel*='stylesheet'][href]")
    .map((_, element) => staticDocument(element).attr("href") ?? "")
    .get()
    .filter(Boolean);

  const rendered = await runRenderedScan(response.url);
  const renderedHtmlLower = rendered.html.toLowerCase();
  const renderedDocument = rendered.status === "success" ? cheerio.load(rendered.html) : null;

  const scripts = uniqueStrings([...staticScripts, ...rendered.scripts]);
  const stylesheets = uniqueStrings([...staticStylesheets, ...rendered.stylesheets]);

  const mergedHtmlLower = renderedHtmlLower ? `${htmlLower}\n${renderedHtmlLower}` : htmlLower;

  const context: DetectionContext = {
    initialUrl,
    domain: new URL(response.url).hostname,
    finalUrl: rendered.finalUrl ?? response.url,
    statusCode: response.status,
    responseTimeMs,
    headers,
    headerNamesLower: Object.keys(headers).join(" ").toLowerCase(),
    htmlLower: mergedHtmlLower,
    scripts,
    scriptsLowerJoined: scripts.map((script) => script.toLowerCase()).join("\n"),
    stylesheets,
    stylesheetsLowerJoined: stylesheets.map((sheet) => sheet.toLowerCase()).join("\n"),
    metaGenerator: (staticDocument('meta[name="generator"]').attr("content") ?? "").toLowerCase()
  };

  const technologies = rules
    .map<Technology | null>((rule) => {
      const evidence = rule.match(context);
      if (evidence.length === 0) {
        return null;
      }

      return {
        name: rule.name,
        category: rule.category,
        icon: rule.icon,
        confidence: confidenceFromEvidence(evidence),
        version: inferTechnologyVersion(rule.name, context),
        evidence
      };
    })
    .filter((technology): technology is Technology => technology !== null);

  const sortedTechnologies = dedupeTechnologies(technologies).sort((a, b) => {
    const categoryCompare = a.category.localeCompare(b.category);
    if (categoryCompare !== 0) {
      return categoryCompare;
    }

    const confidenceCompare =
      DETECTION_CONFIDENCE_RANK[b.confidence] - DETECTION_CONFIDENCE_RANK[a.confidence];
    if (confidenceCompare !== 0) {
      return confidenceCompare;
    }

    return a.name.localeCompare(b.name);
  });

  const securityHeaders: SecurityHeader[] = SECURITY_HEADER_CATALOG.map((item) => {
    const value = getHeader(headers, item.name);
    return {
      name: item.name,
      label: item.label,
      description: item.description,
      present: Boolean(value),
      value: value || null
    };
  });

  const securityScore = securityHeaders.filter((header) => header.present).length;

  const headersPreview: HeaderPreview[] = HEADER_PREVIEW_KEYS.map((name) => {
    const value = getHeader(headers, name);
    if (!value) {
      return null;
    }

    return {
      name,
      value
    };
  }).filter((item): item is HeaderPreview => item !== null);

  const scriptHosts = scripts
    .map((script) => absoluteHost(script, context.finalUrl))
    .filter((host): host is string => host !== null);

  const stylesheetHosts = stylesheets
    .map((sheet) => absoluteHost(sheet, context.finalUrl))
    .filter((host): host is string => host !== null);

  const analysisDocument = renderedDocument ?? staticDocument;

  const iframeSources = analysisDocument("iframe[src]")
    .map((_, element) => analysisDocument(element).attr("src") ?? "")
    .get()
    .filter(Boolean);

  const imageSources = analysisDocument("img[src]")
    .map((_, element) => analysisDocument(element).attr("src") ?? "")
    .get()
    .filter(Boolean);

  const iframeHosts = iframeSources
    .map((value) => absoluteHost(value, context.finalUrl))
    .filter((host): host is string => host !== null);

  const imageHosts = imageSources
    .map((value) => absoluteHost(value, context.finalUrl))
    .filter((host): host is string => host !== null);

  const domainLower = context.domain.toLowerCase();
  const externalScriptCount = scriptHosts.filter((host) => !isLikelyFirstParty(host, domainLower)).length;
  const externalStylesheetCount = stylesheetHosts.filter(
    (host) => !isLikelyFirstParty(host, domainLower)
  ).length;

  const thirdParties = buildThirdPartyReport(
    [...scriptHosts, ...stylesheetHosts, ...iframeHosts, ...imageHosts, ...rendered.requestHosts],
    domainLower
  );
  const siteProfile = buildSiteProfile(sortedTechnologies);

  return {
    domain: context.domain,
    initialUrl,
    url: context.finalUrl,
    statusCode: context.statusCode,
    usesHttps: context.finalUrl.startsWith("https://"),
    redirected: context.finalUrl !== initialUrl,
    responseTimeMs: context.responseTimeMs,
    contentType: getHeader(headers, "content-type") || "unknown",
    technologies: sortedTechnologies,
    siteProfile,
    renderedScan: {
      status: rendered.status,
      reason: rendered.reason,
      durationMs: rendered.durationMs,
      scriptCount: rendered.scripts.length,
      stylesheetCount: rendered.stylesheets.length,
      requestCount: rendered.requestCount
    },
    page: {
      title: analysisDocument("title").first().text().trim() || "Untitled",
      description:
        (analysisDocument('meta[name="description"]').attr("content") ?? "").trim() ||
        "No meta description detected.",
      language: (analysisDocument("html").attr("lang") ?? "").trim() || "Unknown",
      generator:
        (analysisDocument('meta[name="generator"]').attr("content") ?? "").trim() ||
        "Unknown",
      canonicalUrl:
        (analysisDocument('link[rel="canonical"]').attr("href") ?? "").trim() ||
        "No canonical URL detected."
    },
    assets: {
      scriptCount: scripts.length,
      externalScriptCount,
      inlineScriptCount: Math.max(
        staticDocument("script:not([src])").length,
        renderedDocument?.("script:not([src])").length ?? 0
      ),
      stylesheetCount: stylesheets.length,
      externalStylesheetCount,
      iframeCount: Math.max(staticDocument("iframe").length, renderedDocument?.("iframe").length ?? 0),
      imageCount: Math.max(staticDocument("img").length, renderedDocument?.("img").length ?? 0),
      scriptHosts: countHosts(scriptHosts, 8)
    },
    thirdParties,
    security: {
      grade: securityGrade(securityScore, securityHeaders.length),
      score: securityScore,
      maxScore: securityHeaders.length,
      headers: securityHeaders
    },
    headers: headersPreview,
    scannedAt: new Date().toISOString()
  };
}
