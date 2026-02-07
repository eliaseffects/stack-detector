export type TechnologyCategory =
  | "Framework"
  | "UI"
  | "CMS"
  | "Server"
  | "Backend"
  | "Hosting"
  | "Infrastructure"
  | "Analytics"
  | "Payments"
  | "Customer Support"
  | "Monitoring"
  | "Libraries"
  | "Fonts";

export type DetectionConfidence = "high" | "medium" | "low";

export type Technology = {
  name: string;
  category: TechnologyCategory;
  icon: string;
  confidence: DetectionConfidence;
  version: string | null;
  evidence: string[];
};

export type HeaderPreview = {
  name: string;
  value: string;
};

export type SecurityHeader = {
  name: string;
  label: string;
  description: string;
  present: boolean;
  value: string | null;
};

export type SecuritySummary = {
  grade: "A" | "B" | "C" | "D" | "F";
  score: number;
  maxScore: number;
  headers: SecurityHeader[];
};

export type HostStat = {
  host: string;
  count: number;
};

export type AssetSummary = {
  scriptCount: number;
  externalScriptCount: number;
  inlineScriptCount: number;
  stylesheetCount: number;
  externalStylesheetCount: number;
  iframeCount: number;
  imageCount: number;
  scriptHosts: HostStat[];
};

export type PageSignals = {
  title: string;
  description: string;
  language: string;
  generator: string;
  canonicalUrl: string;
};

export type AnalyzeData = {
  domain: string;
  initialUrl: string;
  url: string;
  statusCode: number;
  usesHttps: boolean;
  redirected: boolean;
  responseTimeMs: number;
  contentType: string;
  technologies: Technology[];
  siteProfile: {
    websiteBuilder: string | null;
    cms: string | null;
    framework: string | null;
    hosting: string | null;
    ecommerce: string | null;
    confidence: DetectionConfidence;
    rationale: string[];
  };
  renderedScan: {
    status: "success" | "failed" | "skipped";
    reason: string | null;
    durationMs: number | null;
    scriptCount: number;
    stylesheetCount: number;
    requestCount: number;
  };
  page: PageSignals;
  assets: AssetSummary;
  thirdParties: Array<{
    host: string;
    category:
      | "Analytics"
      | "Ads"
      | "Payments"
      | "Support"
      | "Social"
      | "Video"
      | "Tag Manager"
      | "Monitoring"
      | "CDN/Assets"
      | "Unknown";
    count: number;
  }>;
  security: SecuritySummary;
  headers: HeaderPreview[];
  scannedAt: string;
};

export type AnalyzeResponse = {
  status: "success";
  data: AnalyzeData;
};

export type AnalyzeErrorResponse = {
  status: "error";
  error: string;
};
