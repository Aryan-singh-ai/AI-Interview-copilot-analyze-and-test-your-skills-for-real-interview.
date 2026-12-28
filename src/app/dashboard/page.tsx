"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import JobDescription, { type SavedJob } from "@/components/JobDescription";
import ResumeUpload from "@/components/ResumeUpload";
import { JOB_ROLES } from "@/lib/ai/prompts";
import { weakestTopics, weeklyAverages } from "@/lib/progress";

type SavedAnswer = {
  id: string; question: string; topic: string | null; isFollowUp: boolean; score: number | null;
  strengths: string[]; weaknesses: string[]; improvedAnswer: string | null; createdAt: string;
};

type SavedInterview = {
  id: string; role: string; overallScore: number | null; createdAt: string; canResume: boolean;
  report: { summary: string; strengths: string[]; improvements: string[] } | null;
  responses: SavedAnswer[];
};

const formatScore = (score: number | null) => (score === null ? "N/A" : `${score.toFixed(1)}/10`);

export default function Dashboard() {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState(JOB_ROLES[0]);
  const [selectedFeedback, setSelectedFeedback] = useState<SavedInterview | null>(null);
  const [job, setJob] = useState<SavedJob | null>(null);
  const [interviews, setInterviews] = useState<SavedInterview[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchInterviews = async () => {
      try {
        const res = await fetch("/api/interviews");
        if (res.status === 401) return router.push("/");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setInterviews(data.interviews);
      } catch (e) {
        console.error("Failed to fetch interviews:", e);
        setLoadError("Your interview history could not be loaded. Please refresh the page.");
      } finally {
        setLoading(false);
      }
    };
    fetchInterviews();
  }, [router]);

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
  };

  const startInterview = () => {
    const params = new URLSearchParams({ role: selectedRole, experience: "2" });
    if (job) params.set("job", job.id);
    router.push(`/interview?${params}`);
  };

  const answers = interviews.flatMap((interview) => interview.responses);
  const week = weeklyAverages(answers);
  const weakTopics = weakestTopics(answers);

  return (
    <div className="min-h-screen bg-white text-slate-900 p-8 relative">
      <header className="flex justify-between items-center mb-12 max-w-6xl mx-auto border-b border-green-100 pb-6">
        <h1 className="text-3xl font-extrabold text-green-700">Dashboard</h1>
        <div className="flex items-center gap-3">
          {/* Manual Role Picker */}
          <select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="px-4 py-2 bg-white border border-green-200 rounded-xl text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-green-400 cursor-pointer"
          >
            {JOB_ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <button
            onClick={startInterview}
            className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl font-bold transition-all shadow-[0_10px_20px_rgba(34,197,94,0.2)]"
          >
            Start Interview
          </button>
          <button onClick={signOut} className="text-slate-500 hover:text-green-600 font-medium">
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="col-span-1 md:col-span-2 space-y-8">
          <section className="bg-white border border-green-100 p-8 rounded-3xl shadow-[0_10px_30px_rgba(34,197,94,0.05)]">
            <h2 className="text-2xl font-bold mb-6 text-slate-800">Interview History</h2>
            <div className="space-y-4">
              {loading ? (
                <div className="text-center py-12">
                  <div className="w-10 h-10 border-4 border-green-200 border-t-green-600 rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-slate-500 text-sm">Loading your history...</p>
                </div>
              ) : loadError ? (
                <p role="alert" className="text-center py-12 text-sm text-red-500 font-medium">{loadError}</p>
              ) : interviews.length === 0 ? (
                <div className="text-center py-12 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-slate-500 text-sm mb-4">No interviews yet. Start your first one!</p>
                  <button 
                    onClick={startInterview}
                    className="text-green-600 font-bold hover:underline"
                  >
                    Start Now →
                  </button>
                </div>
              ) : (
                interviews.map((interview) => (
                  <div key={interview.id} className="flex justify-between items-center p-6 bg-green-50/50 rounded-2xl border border-green-100 hover:border-green-300 transition-colors">
                    <div>
                      <h3 className="font-bold text-lg text-slate-800">{interview.role}</h3>
                      <p className="text-sm text-slate-500 font-medium">
                        Score: <span className="text-green-600 font-bold">{formatScore(interview.overallScore)}</span> • {new Date(interview.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex gap-2">
                    {interview.canResume && (
                      <button
                        onClick={() => router.push(`/interview?role=${encodeURIComponent(interview.role)}&interview=${interview.id}`)}
                        className="px-4 py-2 bg-green-600 text-white hover:bg-green-700 rounded-lg text-sm font-bold shadow-sm"
                      >
                        Resume
                      </button>
                    )}
                    <button 
                      onClick={() => setSelectedFeedback(interview)}
                      className="px-4 py-2 bg-white text-green-600 hover:bg-green-50 border border-green-200 rounded-lg text-sm font-bold shadow-sm"
                    >
                      View Feedback
                    </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <JobDescription job={job} onChange={setJob} />

          <ResumeUpload jobId={job?.id} />
        </div>

        <div className="space-y-8">
          <section className="bg-white border border-green-100 p-8 rounded-3xl shadow-[0_10px_30px_rgba(34,197,94,0.05)]">
            <h2 className="text-xl font-bold mb-6 text-slate-800">Weekly Progress</h2>
            <div className="h-40 flex items-end gap-2 justify-between">
              {week.map(({ label, average }) => (
                <div
                  key={label}
                  title={average === null ? `${label}: no answers` : `${label}: average ${formatScore(average)}`}
                  className={`w-8 rounded-t-lg transition-colors ${average === null ? "bg-slate-100" : "bg-green-500/80 hover:bg-green-400"}`}
                  style={{ height: `${Math.max((average ?? 0) * 10, 2)}%` }}
                />
              ))}
            </div>
            <div className="flex justify-between gap-2 mt-4 text-xs font-bold text-slate-400">
              {week.map(({ label }) => <span key={label} className="w-8 text-center">{label}</span>)}
            </div>
            <p className="mt-4 text-xs text-slate-500">
              {week.some((day) => day.average !== null) ? "Average answer score per day, out of 10." : "No answers in the last seven days."}
            </p>
          </section>

          <section className="bg-white border border-green-100 p-8 rounded-3xl shadow-[0_10px_30px_rgba(34,197,94,0.05)]">
            <h2 className="text-xl font-bold mb-6 text-slate-800">Skill Weaknesses</h2>
            {weakTopics.length === 0 ? (
              <p className="text-sm text-slate-500">
                {answers.length === 0 ? "Answer some questions to see where to improve." : "No weak topics in your latest answers."}
              </p>
            ) : (
              <ul className="space-y-4">
                {weakTopics.map(({ topic, score }) => (
                  <li key={topic}>
                    <div className="flex justify-between gap-3 text-sm font-bold text-slate-600 mb-1">
                      <span>{topic}</span><span className="shrink-0">{formatScore(score)}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-3">
                      <div className="bg-green-500 h-3 rounded-full" style={{ width: `${score * 10}%` }}></div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      {/* Feedback Modal */}
      {selectedFeedback && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-8 shadow-2xl border border-green-100 relative">
            <button 
              onClick={() => setSelectedFeedback(null)}
              aria-label="Close feedback"
              className="absolute top-6 right-6 w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 font-bold"
            >
              ✕
            </button>
            <h2 className="text-2xl font-bold mb-2">Feedback: {selectedFeedback.role}</h2>
            <div className="inline-block px-3 py-1 bg-green-100 text-green-700 font-bold rounded-lg mb-6">
              Score: {formatScore(selectedFeedback.overallScore)}
            </div>
            
            <div className="space-y-6">
              {selectedFeedback.report && (
                <div className="space-y-4">
                  <p className="text-sm text-slate-700 leading-relaxed">{selectedFeedback.report.summary}</p>
                  <FeedbackList title="Strengths" icon="✓" color="text-green-500" items={selectedFeedback.report.strengths} />
                  <FeedbackList title="Areas for Improvement" icon="⚠" color="text-orange-500" items={selectedFeedback.report.improvements} />
                </div>
              )}

              {selectedFeedback.responses.length === 0 && (
                <p className="text-sm text-slate-500">No answers have been evaluated in this interview yet.</p>
              )}

              {selectedFeedback.responses.map((answer) => (
                <details key={answer.id} open={selectedFeedback.responses.length === 1} className="border border-green-100 rounded-2xl p-4">
                  <summary className="cursor-pointer font-bold text-slate-800">
                    {answer.isFollowUp && "Follow-up: "}{answer.question} <span className="text-green-600">({formatScore(answer.score)})</span>
                  </summary>
                  <div className="space-y-4 mt-4">
                    <FeedbackList title="Strengths" icon="✓" color="text-green-500" items={answer.strengths} />
                    <FeedbackList title="Areas for Improvement" icon="⚠" color="text-orange-500" items={answer.weaknesses} />
                    {answer.improvedAnswer && (
                      <div className="bg-green-50 p-4 rounded-2xl border border-green-100">
                        <h3 className="font-bold text-green-800 mb-2">💡 How to Improve</h3>
                        <p className="text-sm text-green-700 leading-relaxed">{answer.improvedAnswer}</p>
                      </div>
                    )}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FeedbackList({ title, icon, color, items }: { title: string; icon: string; color: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-2"><span className={color}>{icon}</span> {title}</h3>
      <ul className="list-disc pl-5 text-slate-600 space-y-1">
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
}
