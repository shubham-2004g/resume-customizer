"use client";

import { useState } from "react";
import { downloadDocx, downloadPdf, type Resume } from "./download";

const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";

function Tags({ items, color }: { items: string[]; color: string }) {
  if (!items.length) return <p className="text-sm text-slate-500">None</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item, i) => (
        <li key={i} className={`rounded-full px-3 py-1 text-sm ${color}`}>{item}</li>
      ))}
    </ul>
  );
}

export default function Results({ resume }: { resume: Resume }) {
  const [showOriginal, setShowOriginal] = useState(false);

  return (
    <div className="mt-10 space-y-6">
      <div className="grid gap-6 md:grid-cols-3">
        <section className={`${card} flex flex-col items-center justify-center`}>
          <span className="text-5xl font-bold text-indigo-600">{resume.match_score}%</span>
          <span className="mt-1 text-sm text-slate-500">Keyword match score</span>
        </section>
        <section className={card}>
          <h2 className="mb-3 font-semibold">Matching skills</h2>
          <Tags items={resume.matching_skills} color="bg-green-100 text-green-800" />
        </section>
        <section className={card}>
          <h2 className="mb-3 font-semibold">Missing keywords</h2>
          <Tags items={resume.missing_keywords} color="bg-amber-100 text-amber-800" />
          <p className="mt-3 text-xs text-slate-500">Add these only if you really have the skill.</p>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
          Compare with original
        </label>
        <div className="flex gap-3">
          <button onClick={() => downloadPdf(resume)} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Download PDF</button>
          <button onClick={() => downloadDocx(resume)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold">Download DOCX</button>
        </div>
      </div>

      <article className={`${card} space-y-6 sm:p-8`}>
        <header className="border-b border-slate-200 pb-4">
          <h2 className="text-2xl font-bold">{resume.name}</h2>
          <p className="break-words text-sm text-slate-600">{resume.contact}</p>
        </header>
        <section>
          <h3 className="mb-2 font-semibold uppercase text-indigo-700">Summary</h3>
          <p>{resume.summary}</p>
        </section>
        <section>
          <h3 className="mb-2 font-semibold uppercase text-indigo-700">Skills</h3>
          <p>{resume.skills.join(", ")}</p>
        </section>
        <section>
          <h3 className="mb-2 font-semibold uppercase text-indigo-700">Experience and Projects</h3>
          {resume.experience.map((entry, i) => (
            <div key={i} className="mb-4">
              <h4 className="font-semibold">{entry.title}</h4>
              <ul className="mt-1 list-disc space-y-2 pl-5">
                {entry.bullets.map((b, j) => (
                  <li key={j}>
                    {b.rewritten}
                    {showOriginal && <p className="mt-1 rounded bg-slate-100 p-2 text-sm text-slate-600">Original: {b.original}</p>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {[
          ["Education", resume.education],
          ["Certifications", resume.certifications],
        ].map(([title, items]) =>
          items.length ? (
            <section key={title as string}>
              <h3 className="mb-2 font-semibold uppercase text-indigo-700">{title}</h3>
              <ul className="list-disc pl-5">
                {(items as string[]).map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </section>
          ) : null,
        )}
      </article>
    </div>
  );
}