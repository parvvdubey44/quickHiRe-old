import express from "express";
import type { BriefRequest, BriefResponse, RepoSummary } from "../src/types.ts";
import { checkHiddenText, checkTechYears, checkTimeline } from "./checks.ts";
import { checkOwnership, LOGIN_RE, parseRepoUrl, repoEvidence } from "./github.ts";
import { extractResume, MODEL, PROMPT_VERSION, writeBrief } from "./llm.ts";

const PORT = Number(process.env.PORT) || 5001;
const app = express();
app.use(express.json({ limit: "1mb" }));

function validate(b: Partial<BriefRequest>): string | null {
  if (typeof b.jd !== "string" || b.jd.trim().length < 50 || b.jd.length > 20_000) return "Job description must be 50–20,000 characters.";
  if (typeof b.resumeText !== "string" || b.resumeText.trim().length < 200 || b.resumeText.length > 50_000) return "Resume text must be 200–50,000 characters.";
  if (b.clientNotes !== undefined && (typeof b.clientNotes !== "string" || b.clientNotes.length > 5_000)) return "Client notes must be under 5,000 characters.";
  if (!Array.isArray(b.repoUrls) || b.repoUrls.length > 3) return "Add at most 3 repository URLs.";
  for (const u of b.repoUrls) if (typeof u !== "string" || !parseRepoUrl(u)) return `Not a GitHub repository URL: ${String(u).slice(0, 100)}`;
  if (b.githubUser && (typeof b.githubUser !== "string" || !LOGIN_RE.test(b.githubUser))) return "GitHub username is not valid.";
  if (b.ownershipCode && (typeof b.ownershipCode !== "string" || !/^[\w-]{4,40}$/.test(b.ownershipCode))) return "Ownership code must be 4–40 letters, digits, - or _.";
  return null;
}

async function buildBrief(req: BriefRequest): Promise<BriefResponse> {
  const extracted = await extractResume(req.resumeText);

  // The username can come from the AI's reading of the resume, so check it before it goes into a URL.
  const fromResume = extracted.githubUsername && LOGIN_RE.test(extracted.githubUsername) ? extracted.githubUsername : null;
  const login = req.githubUser || fromResume || (req.repoUrls[0] ? parseRepoUrl(req.repoUrls[0])!.owner : null);

  const [repos, ownership] = await Promise.all([
    Promise.all(
      req.repoUrls.map((u) => {
        const { owner, repo } = parseRepoUrl(u)!;
        return repoEvidence(owner, repo, login).catch((e: Error): RepoSummary => ({ url: u, error: e.message }));
      }),
    ),
    login && req.ownershipCode ? checkOwnership(login, req.ownershipCode).catch(() => null) : Promise.resolve(null),
  ]);

  const checks = [...checkTimeline(extracted.jobs), ...checkTechYears(extracted.skills), ...checkHiddenText(req.resumeText)];
  const ai = await writeBrief({ jd: req.jd, clientNotes: req.clientNotes ?? "", resumeText: req.resumeText, extracted, checks, repos, login, ownership });

  return {
    ai,
    checks,
    github: { login, ownership, repos: repos.map(({ files: _files, ...r }: RepoSummary & { files?: unknown }) => r) },
    meta: { model: MODEL, promptVersion: PROMPT_VERSION, generatedAt: new Date().toISOString() },
  };
}

app.post("/api/brief", async (req, res) => {
  const body = (req.body ?? {}) as Partial<BriefRequest>;
  const problem = validate(body);
  if (problem) return void res.status(400).json({ error: problem });
  try {
    res.json(await buildBrief(body as BriefRequest));
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: err instanceof Error ? err.message : "Something went wrong." });
  }
});

app.listen(PORT, () => console.log(`quickHiRe API on http://localhost:${PORT}`));
