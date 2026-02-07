import { DetectionConfidence, Technology, TechnologyCategory } from "@/lib/types";

const orderedCategories: TechnologyCategory[] = [
  "Framework",
  "UI",
  "CMS",
  "Backend",
  "Server",
  "Hosting",
  "Infrastructure",
  "Analytics",
  "Payments",
  "Customer Support",
  "Monitoring",
  "Libraries",
  "Fonts"
];

const confidenceRank: Record<DetectionConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1
};

export function groupTechnologiesByCategory(
  technologies: Technology[]
): Array<{ category: TechnologyCategory; items: Technology[] }> {
  const groups = new Map<TechnologyCategory, Technology[]>();

  for (const technology of technologies) {
    const list = groups.get(technology.category) ?? [];
    list.push(technology);
    groups.set(technology.category, list);
  }

  return orderedCategories
    .filter((category) => groups.has(category))
    .map((category) => ({
      category,
      items: (groups.get(category) ?? []).sort((a, b) => {
        const confidenceCompare = confidenceRank[b.confidence] - confidenceRank[a.confidence];
        if (confidenceCompare !== 0) {
          return confidenceCompare;
        }

        return a.name.localeCompare(b.name);
      })
    }));
}

export function asHttpUrl(rawValue: string): string {
  const cleaned = rawValue.trim();
  if (!cleaned) {
    throw new Error("Enter a website URL.");
  }

  const valueWithProtocol = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : `https://${cleaned}`;

  let parsed: URL;
  try {
    parsed = new URL(valueWithProtocol);
  } catch {
    throw new Error("Enter a valid URL.");
  }

  if (!/^https?:$/i.test(parsed.protocol)) {
    throw new Error("Only http and https URLs are supported.");
  }

  return parsed.toString();
}
