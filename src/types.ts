// Shared between the server and the browser.

export type BriefRequest = {
  jd: string;
  clientNotes?: string;
  resumeText: string;
  repoUrls: string[];
  githubUser?: string;
  ownershipCode?: string;
};

export type Flag = {
  kind: "overlap" | "gap" | "date" | "tech_years" | "hidden_text";
  detail: string;
};

export type RepoSummary = {
  url: string;
  error?: string;
  fork?: boolean;
  parent?: string | null;
  createdAt?: string;
  pushedAt?: string;
  commitCount?: number;
  candidateShare?: number | null; // 0..1 of commits on the default branch
  topContributors?: { login: string; commits: number }[];
  firstCommit?: { date: string; additions: number; files: number } | null;
  hasTests?: boolean;
  hasCI?: boolean;
  filesRead?: string[];
};

export type Label = "Supported" | "Not verified" | "Inconsistent";

export type Question = {
  title: string;
  targets: string;
  ask: string;
  followUps: string[];
  goodSigns: string[];
  redFlags: string[];
};

export type AiBrief = {
  role: string;
  summary: string;
  claims: { claim: string; label: Label; why: string }[];
  inconsistencies: string[];
  hiddenText: string[];
  couldNotCheck: string[];
  questions: Question[];
};

export type BriefResponse = {
  ai: AiBrief;
  checks: Flag[];
  github: { login: string | null; ownership: boolean | null; repos: RepoSummary[] };
  meta: { model: string; promptVersion: string; generatedAt: string };
};
