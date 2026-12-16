// Facts about a repo from the official GitHub REST API. No scraping, no code execution.
import type { RepoSummary } from "../src/types.ts";

const API = "https://api.github.com";
const baseHeaders: Record<string, string> = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "quickhire",
};
if (process.env.GITHUB_TOKEN) baseHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function gh(path: string, accept?: string): Promise<Response> {
  const res = await fetch(API + path, { headers: accept ? { ...baseHeaders, Accept: accept } : baseHeaders });
  if (!res.ok) {
    const hint =
      res.status === 401 ? " (GITHUB_TOKEN in .env is invalid or expired: replace it, or remove it to use the 60/hour anonymous limit)"
      : res.status === 403 || res.status === 429 ? " (rate limit: add GITHUB_TOKEN to .env)"
      : res.status === 404 ? " (repo not found or private)"
      : "";
    throw new Error(`GitHub returned ${res.status} for ${path}${hint}`);
  }
  return res;
}

export const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

export function parseRepoUrl(url: string): { owner: string; repo: string } | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

/** True if the code word appears on the user's public profile (bio, name, company or blog). */
export async function checkOwnership(login: string, code: string): Promise<boolean> {
  const u = await (await gh(`/users/${login}`)).json();
  return [u.bio, u.name, u.company, u.blog].filter(Boolean).join(" ").includes(code);
}

const SKIP_DIR = /(^|\/)(node_modules|vendor|dist|build|out|\.next|coverage|__pycache__|migrations|public|assets|static|generated)\//i;
const BINARY = /(\.lock|lock\.json|-lock\.yaml|\.min\.(js|css)|\.map|\.(svg|png|jpe?g|gif|ico|webp|woff2?|ttf|pdf|zip))$/i;
const MANIFEST = /(^|\/)(package\.json|requirements\.txt|pyproject\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|Cargo\.toml|Gemfile|composer\.json|docker-compose\.ya?ml|Dockerfile)$/i;
const SOURCE = /\.(ts|tsx|js|jsx|py|go|java|kt|rs|rb|php|cs|swift|dart|vue|svelte|sql)$/i;
const TEST = /(^|\/)(tests?|__tests__|spec)\/|(^|\/)tests?\.\w+$|\.(test|spec)\.\w+$|_test\.go$|test_\w+\.py$/i;
const MAX_FILE_CHARS = 12_000;

type TreeItem = { path: string; type: string; size?: number };

function pickFiles(tree: TreeItem[]): string[] {
  const blobs = tree.filter((t) => t.type === "blob" && !SKIP_DIR.test(t.path) && !BINARY.test(t.path));
  const depth = (p: string) => p.split("/").length;
  const readme = blobs.filter((t) => /^readme(\.\w+)?$/i.test(t.path)).slice(0, 1);
  const manifests = blobs.filter((t) => MANIFEST.test(t.path)).sort((a, b) => depth(a.path) - depth(b.path)).slice(0, 2);
  // ponytail: "biggest non-test source files" as a proxy for the important code; swap for import-graph ranking if picks look poor.
  const sources = blobs
    .filter((t) => SOURCE.test(t.path) && !TEST.test(t.path) && (t.size ?? 0) > 400 && (t.size ?? 0) < 40_000)
    .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
    .slice(0, 5);
  return [...readme, ...manifests, ...sources].map((t) => t.path);
}

export async function repoEvidence(
  owner: string,
  repo: string,
  candidateLogin: string | null,
): Promise<RepoSummary & { files: { path: string; content: string }[] }> {
  const base = `/repos/${owner}/${repo}`;
  const meta = await (await gh(base)).json();
  const branch = encodeURIComponent(meta.default_branch);

  const contribRes = await gh(`${base}/contributors?per_page=100`);
  const contributors: { login: string; contributions: number }[] = contribRes.status === 204 ? [] : await contribRes.json();
  const total = contributors.reduce((n, c) => n + c.contributions, 0);
  const mine = candidateLogin ? contributors.find((c) => c.login.toLowerCase() === candidateLogin.toLowerCase()) : undefined;

  // Commit count and first commit via the pagination "last" link.
  const commitsRes = await gh(`${base}/commits?per_page=1`);
  const lastPage = commitsRes.headers.get("link")?.match(/[?&]page=(\d+)>; rel="last"/)?.[1];
  const newest = await commitsRes.json();
  const firstList = lastPage ? await (await gh(`${base}/commits?per_page=1&page=${lastPage}`)).json() : newest;
  let firstCommit: RepoSummary["firstCommit"] = null;
  if (firstList[0]) {
    const c = await (await gh(`${base}/commits/${firstList[0].sha}`)).json();
    firstCommit = { date: c.commit.author.date, additions: c.stats?.additions ?? 0, files: c.files?.length ?? 0 };
  }

  const tree: TreeItem[] = (await (await gh(`${base}/git/trees/${branch}?recursive=1`)).json()).tree ?? [];
  const paths = pickFiles(tree);
  const files = await Promise.all(
    paths.map(async (path) => {
      const enc = path.split("/").map(encodeURIComponent).join("/");
      const text = await (await gh(`${base}/contents/${enc}?ref=${branch}`, "application/vnd.github.raw+json")).text();
      return { path, content: text.length > MAX_FILE_CHARS ? text.slice(0, MAX_FILE_CHARS) + "\n…[truncated]" : text };
    }),
  );

  return {
    url: meta.html_url,
    fork: meta.fork,
    parent: meta.parent?.full_name ?? null,
    createdAt: meta.created_at,
    pushedAt: meta.pushed_at,
    commitCount: lastPage ? Number(lastPage) : newest.length,
    candidateShare: candidateLogin && total ? (mine?.contributions ?? 0) / total : null,
    topContributors: contributors.slice(0, 3).map((c) => ({ login: c.login, commits: c.contributions })),
    firstCommit,
    hasTests: tree.some((t) => t.type === "blob" && TEST.test(t.path)),
    hasCI: tree.some((t) => /^\.github\/workflows\/|^\.gitlab-ci\.yml$|^\.circleci\//.test(t.path)),
    filesRead: paths,
    files,
  };
}
