"use client";

import { useState } from "react";
import Results from "./Results";
import type { Resume } from "./download";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8001";
const MAX_SIZE = 5 * 1024 * 1024;
const MIN_JD = 50;
const MAX_JD = 10000;

export default function Home() {
  const [jd, setJd] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Resume | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function pickFile(picked?: File) {
    if (!picked) return;
    setError("");
    setFile(null);
    if (!/\.(pdf|docx)$/i.test(picked.name)) return setError("Only PDF or DOCX files are allowed.");
    if (picked.size > MAX_SIZE) return setError("File is too large. Maximum size is 5 MB.");
    setFile(picked);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (jd.trim().length < MIN_JD) return setError(`Job description must be at least ${MIN_JD} characters.`);
    if (!file) return setError("Please upload your resume.");

    const body = new FormData();
    body.append("file", file);
    body.append("job_description", jd);

    setLoading(true);
    setResult(null);
    try {
      const response = await fetch(`${API_URL}/customize`, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(150_000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed.");
      setResult(data);
    } catch (err) {
      const known = err instanceof Error && err.name === "Error";
      setError(known ? (err as Error).message : "Could not reach the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="mb-8 text-center">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Resume Customizer</h1>
        <p className="mt-2 text-slate-600">Tailor your resume to any job description, without adding anything untrue.</p>
      </header>

      <form onSubmit={submit} noValidate className="grid gap-6 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <label htmlFor="jd" className="font-semibold">1. Job description</label>
          <textarea
            id="jd"
            value={jd}
            maxLength={MAX_JD}
            onChange={(e) => setJd(e.target.value)}
            placeholder="Paste the full job description here..."
            className="mt-3 h-56 w-full resize-none rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
          <p className="mt-1 text-right text-xs text-slate-500">{jd.length} / {MAX_JD}</p>
        </section>

        <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <span className="font-semibold">2. Your resume</span>
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pickFile(e.dataTransfer.files[0]);
            }}
            className="mt-3 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 p-6 text-center hover:border-indigo-400 hover:bg-indigo-50 focus-within:border-indigo-500"
          >
            <input type="file" accept=".pdf,.docx" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
            {file ? (
              <>
                <span className="break-all font-medium">{file.name}</span>
                <span className="text-sm text-slate-500">{(file.size / 1024).toFixed(1)} KB · click to change</span>
              </>
            ) : (
              <>
                <span className="font-medium">Drop your resume here or click to browse</span>
                <span className="text-sm text-slate-500">PDF or DOCX, up to 5 MB</span>
              </>
            )}
          </label>
          <button
            type="submit"
            disabled={loading}
            className="mt-4 rounded-lg bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Customizing..." : "Customize my resume"}
          </button>
        </section>
      </form>

      {error && (
        <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
      )}

      {loading && (
        <div role="status" className="mt-10 flex flex-col items-center gap-3 text-slate-600">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          Analyzing your resume. This can take up to a minute.
        </div>
      )}

      {result && <Results resume={result} />}
    </main>
  );
}