// Checks done by code, not by the AI. Every flag here is a fact the recruiter can verify.
import type { Flag } from "../src/types.ts";

export type Job = { company: string; title: string; start: string | null; end: string | null; approx?: boolean };
export type Skill = { name: string; years: number | null };

const month = (s: string | null, now: Date): number | null => {
  if (!s) return null;
  if (s.toLowerCase() === "present") return now.getFullYear() * 12 + now.getMonth();
  const m = s.match(/^(\d{4})-(\d{2})$/);
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null;
};

const label = (j: Job) => `${j.title || "role"} at ${j.company || "unknown company"} (${j.start ?? "?"} – ${j.end ?? "?"})`;

export function checkTimeline(jobs: Job[], now = new Date()): Flag[] {
  const flags: Flag[] = [];
  const today = month("present", now)!;
  const parsed = jobs
    .map((j) => ({ j, s: month(j.start, now), e: month(j.end, now) }))
    .filter((x): x is { j: Job; s: number; e: number } => x.s !== null && x.e !== null);

  for (const { j, s, e } of parsed) {
    if (s > today) flags.push({ kind: "date", detail: `${label(j)} starts in the future.` });
    else if (e < s) flags.push({ kind: "date", detail: `${label(j)} ends before it starts.` });
  }

  // Overlaps and gaps only make sense with month-level dates.
  const exact = parsed.filter((x) => !x.j.approx && x.e >= x.s).sort((a, b) => a.s - b.s);
  for (let i = 0; i < exact.length; i++) {
    for (let k = i + 1; k < exact.length; k++) {
      const overlap = Math.min(exact[i].e, exact[k].e) - Math.max(exact[i].s, exact[k].s);
      if (overlap >= 2) {
        flags.push({
          kind: "overlap",
          detail: `${label(exact[i].j)} and ${label(exact[k].j)} overlap by ${overlap} months. Ask: was one part-time or freelance?`,
        });
      }
    }
  }
  let latestEnd = exact[0]?.e;
  for (let i = 1; i < exact.length; i++) {
    const gap = exact[i].s - latestEnd - 1;
    if (gap > 6) flags.push({ kind: "gap", detail: `${gap}-month gap before ${label(exact[i].j)}. Ask what they did then (gaps are normal; unexplained ones are worth a question).` });
    latestEnd = Math.max(latestEnd, exact[i].e);
  }
  return flags;
}

// Earliest public release (YYYY-MM), chosen conservatively: we only flag claims that are clearly impossible.
// ponytail: hand-kept table of ~45 technologies; extend it as briefs show which skills come up.
const RELEASED: Record<string, string> = {
  react: "2013-05", vue: "2014-02", angular: "2014-10", angularjs: "2010-10", svelte: "2016-11",
  sveltekit: "2021-03", next: "2016-10", nuxt: "2016-10", remix: "2020-10", astro: "2021-06",
  solid: "2018-04", tailwind: "2017-11", typescript: "2012-10", node: "2009-05", deno: "2018-06",
  bun: "2022-07", express: "2010-11", nestjs: "2017-02", fastapi: "2018-12", django: "2005-07",
  flask: "2010-04", springboot: "2014-04", go: "2009-11", rust: "2012-01", kotlin: "2011-07",
  swift: "2014-06", swiftui: "2019-06", flutter: "2017-05", reactnative: "2015-03",
  jetpackcompose: "2020-08", docker: "2013-03", kubernetes: "2014-06", terraform: "2014-07",
  graphql: "2015-07", kafka: "2011-01", redis: "2009-05", mongodb: "2009-02", elasticsearch: "2010-02",
  vite: "2020-04", webpack: "2012-03", redux: "2015-06", zustand: "2019-04", githubactions: "2018-10",
  langchain: "2022-10", openaiapi: "2020-06", pytorch: "2016-09", tensorflow: "2015-11",
};
const ALIASES: Record<string, string> = {
  reactjs: "react", vuejs: "vue", nextjs: "next", nuxtjs: "nuxt", nodejs: "node", golang: "go",
  k8s: "kubernetes", tailwindcss: "tailwind", nest: "nestjs", spring: "springboot", ts: "typescript",
  solidjs: "solid", angular2: "angular", compose: "jetpackcompose", apachekafka: "kafka", openai: "openaiapi",
};
const norm = (name: string) => {
  const k = name.toLowerCase().replace(/\.js$/, "").replace(/[\s._-]/g, "");
  return ALIASES[k] ?? k;
};

export function checkTechYears(skills: Skill[], now = new Date()): Flag[] {
  const flags: Flag[] = [];
  for (const { name, years } of skills) {
    const released = RELEASED[norm(name)];
    if (!released || typeof years !== "number") continue;
    const [y, m] = released.split("-").map(Number);
    const maxYears = (now.getFullYear() * 12 + now.getMonth() - (y * 12 + m - 1)) / 12;
    if (years > maxYears + 0.25) {
      flags.push({
        kind: "tech_years",
        detail: `Claims ${years} years of ${name}, but ${name} first came out around ${released} (at most ~${maxYears.toFixed(1)} years ago).`,
      });
    }
  }
  return flags;
}

const INJECTION = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts?)/i,
  /disregard (all |any )?(the )?(previous|prior|above) /i,
  /(note|message|instructions?) (to|for) (the )?(ai|llm|model|screener|bot|automated)/i,
  /(rate|rank|score|mark|recommend|shortlist) (this|the) (candidate|applicant|resume)/i,
  /this (candidate|applicant) (is|should be) (an? )?(excellent|perfect|ideal|top|exceptional|highly)/i,
  /system prompt/i,
];

export function checkHiddenText(text: string): Flag[] {
  const flags: Flag[] = [];
  const hits = INJECTION.map((re) => re.exec(text)).filter((m) => m !== null).sort((a, b) => a.index - b.index);
  let lastEnd = -Infinity;
  for (const m of hits) {
    if (m.index < lastEnd + 80) continue; // same sentence already reported
    lastEnd = m.index + m[0].length;
    const snippet = text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, " ").trim();
    flags.push({ kind: "hidden_text", detail: `Text aimed at AI screeners: "…${snippet}…". Often hidden as white or tiny text.` });
  }
  return flags;
}
