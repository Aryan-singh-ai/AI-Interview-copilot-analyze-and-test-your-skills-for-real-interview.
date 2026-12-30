import { z } from "zod";

// What the LLM must return at each step. Anything else is rejected, never stored.
const text = z.string().trim().min(1);
const list = z.array(text);

export const resumeAnalysisSchema = z.object({ summary: z.string(), skills: list, projects: list });
export const jobAnalysisSchema = z.object({ summary: z.string(), requirements: list });
export const questionSchema = z.object({ question: text, hints: list.default([]), topic: text });
export const followUpSchema = z.object({ question: text, hints: list.default([]) });
export const evaluationSchema = z.object({
  score: z.number().min(0).max(10),
  strengths: list,
  weaknesses: list,
  improvedAnswer: text,
  needsFollowUp: z.boolean().default(false),
});
export const feedbackSchema = z.object({ summary: text, strengths: list, improvements: list });

export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;
export type JobAnalysis = z.infer<typeof jobAnalysisSchema>;
export type Evaluation = z.infer<typeof evaluationSchema>;
export type Report = z.infer<typeof feedbackSchema> & { overallScore: number | null; questionsAnswered: number };
