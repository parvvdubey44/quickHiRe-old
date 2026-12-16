import { useState } from "react";
import type { BriefRequest, BriefResponse } from "./types";
import { fileToText, redactContacts } from "./resumeText";
import BriefView from "./BriefView";

const field = "w-full rounded border border-gray-300 bg-white p-2 text-sm focus:border-indigo-500 focus:outline-none";
const lbl = "text-xs font-semibold uppercase tracking-wide text-gray-600";

export default function App() {
  const [jd, setJd] = useState("");
  const [clientNotes, setClientNotes] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [repoUrls, setRepoUrls] = useState("");
  const [githubUser, setGithubUser] = useState("");
  const [ownershipCode, setOwnershipCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [brief, setBrief] = useState<BriefResponse | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      setResumeText(redactContacts(await fileToText(file)));
    } catch {
      setError("Couldn't read that file. Paste the resume text instead.");
    }
  }

  async function generate() {
    setLoading(true);
    setError("");
    const body: BriefRequest = {
      jd,
      clientNotes: clientNotes || undefined,
      resumeText,
      repoUrls: repoUrls.split(/\s+/).filter(Boolean),
      githubUser: githubUser.trim() || undefined,
      ownershipCode: ownershipCode.trim() || undefined,
    };
    try {
      const res = await fetch("/api/brief", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({ error: `Server error (${res.status}). Is the API running? (npm run server)` }));
      if (!res.ok) throw new Error(data.error);
      setBrief(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-gray-100 text-gray-900 print:block print:bg-white">
      <aside className="flex w-[420px] shrink-0 flex-col gap-4 border-r border-gray-200 bg-white p-5 print:hidden">
        <div>
          <h1 className="text-xl font-bold">quickHiRe</h1>
          <p className="text-sm text-gray-500">Check a developer's resume and get a call script before you submit them.</p>
        </div>

        <label className="flex flex-col gap-1">
          <span className={lbl}>Job description *</span>
          <textarea className={`${field} h-32`} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Paste the client's JD" />
        </label>

        <label className="flex flex-col gap-1">
          <span className={lbl}>What this client cares about (optional)</span>
          <textarea className={`${field} h-16`} value={clientNotes} onChange={(e) => setClientNotes(e.target.value)} placeholder='e.g. "Rejects people weak on SQL indexing"' />
        </label>

        <div className="flex flex-col gap-1">
          <span className={lbl}>Resume *</span>
          <input type="file" accept=".pdf,.txt" className="text-sm" onChange={(e) => onFile(e.target.files?.[0])} />
          <textarea className={`${field} h-40 font-mono text-xs`} value={resumeText} onChange={(e) => setResumeText(e.target.value)} placeholder="…or paste the resume text" />
          <span className="text-xs text-gray-500">Emails and phone numbers are removed automatically. Also remove the address before generating.</span>
        </div>

        <label className="flex flex-col gap-1">
          <span className={lbl}>GitHub repositories (optional, up to 3)</span>
          <textarea className={`${field} h-16`} value={repoUrls} onChange={(e) => setRepoUrls(e.target.value)} placeholder="https://github.com/user/repo (one per line)" />
        </label>

        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1">
            <span className={lbl}>GitHub username</span>
            <input className={field} value={githubUser} onChange={(e) => setGithubUser(e.target.value)} placeholder="if not the repo owner" />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className={lbl}>Ownership code</span>
            <input className={field} value={ownershipCode} onChange={(e) => setOwnershipCode(e.target.value)} placeholder="e.g. qh-7319" />
          </label>
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          To confirm the account is theirs, ask the candidate to put the code in their GitHub bio for a day.
        </p>

        <button
          onClick={generate}
          disabled={loading || !jd.trim() || !resumeText.trim()}
          className="rounded bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Working… (30–90 seconds)" : "Generate screening brief"}
        </button>
        {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      </aside>

      <main className="flex-1 overflow-auto p-6 print:p-0">
        {brief ? (
          <BriefView brief={brief} />
        ) : (
          <div className="mx-auto mt-24 max-w-md text-center text-gray-500">
            <p className="font-semibold">No brief yet.</p>
            <p className="text-sm">Add a job description and a resume, then generate. The brief shows which claims hold up and gives you questions to ask on the call.</p>
          </div>
        )}
      </main>
    </div>
  );
}
