import type { ReactNode } from "react";
import type { BriefResponse, Label, RepoSummary } from "./types";

const badge: Record<Label, string> = {
  Supported: "bg-green-100 text-green-800",
  "Not verified": "bg-gray-100 text-gray-700",
  Inconsistent: "bg-amber-100 text-amber-900",
};

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page">
      <h3 className="border-b border-gray-200 pb-1 text-base font-bold">{title}</h3>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

const List = ({ items, empty }: { items: string[]; empty: string }) =>
  items.length ? (
    <ul className="list-disc space-y-1 pl-5 text-sm">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
  ) : (
    <p className="text-sm text-gray-500">{empty}</p>
  );

const date = (s?: string) => (s ? s.slice(0, 10) : "?");

function repoNotes(r: RepoSummary): string {
  if (r.error) return `Couldn't read: ${r.error}`;
  const notes: string[] = [];
  if (r.fork) notes.push(`Fork of ${r.parent ?? "another repo"}`);
  notes.push(`${r.commitCount ?? "?"} commits, ${date(r.createdAt)} → ${date(r.pushedAt)}`);
  if (r.candidateShare != null) notes.push(`${Math.round(r.candidateShare * 100)}% of commits by the candidate's account`);
  if (r.firstCommit) notes.push(`First commit added ${r.firstCommit.additions} lines in ${r.firstCommit.files} files`);
  notes.push(r.hasTests ? "Has tests" : "No tests found");
  if (r.hasCI) notes.push("Has CI");
  return notes.join(" · ");
}

export default function BriefView({ brief }: { brief: BriefResponse }) {
  const { ai, checks, github, meta } = brief;
  return (
    <article className="mx-auto max-w-4xl space-y-6 rounded-lg bg-white p-8 shadow print:max-w-none print:shadow-none">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Screening brief: {ai.role}</h2>
          <p className="text-xs text-gray-500">
            {new Date(meta.generatedAt).toLocaleString()} · {meta.model} · {meta.promptVersion} · AI-assisted. A human makes every decision.
          </p>
        </div>
        <button onClick={() => window.print()} className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50 print:hidden">
          Print / Save PDF
        </button>
      </header>

      <p className="rounded bg-indigo-50 p-3 text-sm">{ai.summary}</p>

      <Section title="Checked by code" note="Facts computed from the resume dates and known release dates. Each one is a question to ask, not a verdict.">
        <List items={checks.map((c) => c.detail)} empty="No date, timeline or hidden-text problems found." />
      </Section>

      <Section title="Claims check" note="'Not verified' is normal: most claims can't be checked from outside. Ask about them on the call.">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-gray-500">
            <tr><th className="w-8 py-1">#</th><th className="py-1">Claim</th><th className="w-28 py-1">Label</th><th className="py-1">Why</th></tr>
          </thead>
          <tbody>
            {ai.claims.map((c, i) => (
              <tr key={i} className="border-t border-gray-100 align-top">
                <td className="py-2 text-gray-500">{i + 1}</td>
                <td className="py-2 pr-3 italic">“{c.claim}”</td>
                <td className="py-2"><span className={`rounded px-2 py-0.5 text-xs font-semibold ${badge[c.label]}`}>{c.label}</span></td>
                <td className="py-2 text-gray-700">{c.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Possible inconsistencies noticed by AI" note="Check these yourself before raising them.">
        <List items={ai.inconsistencies} empty="None noticed." />
      </Section>

      {ai.hiddenText.length > 0 && (
        <Section title="Text aimed at AI screeners (noticed by AI)">
          <List items={ai.hiddenText} empty="" />
        </Section>
      )}

      {github.repos.length > 0 && (
        <Section
          title="GitHub evidence"
          note={`Account: ${github.login ?? "unknown"} · Ownership: ${github.ownership === null ? "not checked" : github.ownership ? "confirmed by code word in profile" : "code word NOT found in profile"}. Forks and big first commits are reasons to ask, not proof.`}
        >
          <ul className="space-y-2 text-sm">
            {github.repos.map((r) => (
              <li key={r.url}>
                <a href={r.url} className="font-semibold text-indigo-700 underline">{r.url.replace("https://github.com/", "")}</a>
                <div className="text-gray-700">{repoNotes(r)}</div>
                {r.filesRead && r.filesRead.length > 0 && <div className="text-xs text-gray-500">Files read: {r.filesRead.join(", ")}</div>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="What this brief could NOT check">
        <List items={ai.couldNotCheck} empty="—" />
      </Section>

      <Section title="Call script (~12–15 minutes)" note='Opening: "I would like to go through a few of the projects on your resume in a bit more detail."'>
        <ol className="space-y-5">
          {ai.questions.map((q, i) => (
            <li key={i} className="break-inside-avoid rounded border border-gray-200 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <h4 className="font-bold">Q{i + 1}. {q.title}</h4>
                <span className="text-xs text-gray-500">checks: {q.targets}</span>
              </div>
              <p className="mt-2"><b>Ask:</b> {q.ask}</p>
              {q.followUps.map((f, k) => <p key={k} className="mt-1 pl-4"><b>Then:</b> {f}</p>)}
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase text-green-700">Good answer mentions</p>
                  {q.goodSigns.map((g, k) => <label key={k} className="mt-1 flex gap-2"><input type="checkbox" className="mt-1" />{g}</label>)}
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-red-700">Red flags</p>
                  <ul className="mt-1 list-disc pl-5">{q.redFlags.map((r, k) => <li key={k}>{r}</li>)}</ul>
                </div>
              </div>
              <div className="mt-3 flex gap-4 border-t border-gray-100 pt-2 text-xs">
                {["Explained clearly", "Partly", "Couldn't explain"].map((o) => (
                  <label key={o} className="flex items-center gap-1"><input type="radio" name={`q${i}`} />{o}</label>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="After the call">
        <div className="flex gap-4 text-sm">
          {["Explained most questions clearly", "Mixed", "Couldn't explain most"].map((o) => (
            <label key={o} className="flex items-center gap-1"><input type="radio" name="overall" />{o}</label>
          ))}
        </div>
        <textarea className="mt-2 h-20 w-full rounded border border-gray-300 p-2 text-sm" placeholder="Notes for the client report" />
      </Section>
    </article>
  );
}
