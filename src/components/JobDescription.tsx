"use client";

import { useState } from "react";

export type SavedJob = { id: string; filename: string };

type Props = { job: SavedJob | null; onChange: (job: SavedJob | null) => void };

export default function JobDescription({ job, onChange }: Props) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const form = new FormData();
      form.append("type", "JOB_DESCRIPTION");
      if (file) form.append("file", file);
      else form.append("text", text);

      const res = await fetch("/api/documents", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to process the job description");
      if (data.document.status !== "READY") throw new Error(data.document.error || "The job description could not be processed. Please try again.");
      onChange({ id: data.document.id, filename: data.document.filename });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white border border-green-100 p-8 rounded-3xl shadow-[0_10px_30px_rgba(34,197,94,0.05)]">
      <h2 className="text-xl font-bold mb-1 text-slate-800">💼 Job Description <span className="text-sm text-slate-400 font-medium">(optional)</span></h2>
      <p className="text-sm text-slate-500 mb-6 font-medium">
        Add the job you are applying for, and your next interview will cover its requirements.
      </p>

      {job ? (
        <div className="bg-green-50 border border-green-100 rounded-2xl p-5 flex items-center justify-between gap-4">
          <p className="text-sm font-bold text-green-800">✅ Ready: {job.filename}. It will be used in the next interview you start.</p>
          <button onClick={() => onChange(null)} className="text-sm text-slate-500 hover:text-green-600 font-medium shrink-0">
            Remove
          </button>
        </div>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={saving || file !== null}
            rows={5}
            aria-label="Job description text"
            placeholder="Paste the job description here..."
            className="w-full p-4 border border-green-200 rounded-2xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-400 disabled:opacity-50"
          />
          <div className="mt-3 flex items-center gap-3 text-sm font-medium">
            <label className="text-green-600 hover:underline cursor-pointer">
              {file ? file.name : "or choose a PDF"}
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                disabled={saving}
                onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(""); }}
              />
            </label>
            {file && !saving && (
              <button onClick={() => setFile(null)} className="text-slate-400 hover:text-green-600">Clear file</button>
            )}
          </div>

          {error && <p role="alert" className="mt-3 text-sm text-red-500 font-medium text-center">{error}</p>}

          {(file || text.trim()) && (
            <button
              onClick={save}
              disabled={saving}
              className="w-full mt-5 py-3 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-[0_10px_20px_rgba(34,197,94,0.2)] flex justify-center items-center gap-2"
            >
              {saving ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Processing job description...
                </>
              ) : (
                "Use This Job Description"
              )}
            </button>
          )}
        </>
      )}
    </section>
  );
}
