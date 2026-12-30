import { z } from "zod";
import { completeAs } from "@/lib/ai/models";
import { blocks, DATA_RULE } from "@/lib/ai/prompts";
import { getAiConfig } from "@/lib/config";
import { checkClaims, type CheckedClaim } from "./metrics";

export const judgeModel = () => process.env.JUDGE_MODEL || getAiConfig().llmModel;

const claimsSchema = z.object({
  claims: z.array(
    z.object({
      claim: z.string().trim().min(1),
      kind: z.enum(["skill", "experience", "project", "other"]),
      quote: z.string(),
      supported: z.boolean(),
    })
  ),
});

const relevanceSchema = z.object({ relevance: z.number().int().min(1).max(5), reason: z.string() });

export type Relevance = z.infer<typeof relevanceSchema>;

export type Sources = { candidate: string; job: string };

// Lists what the response claims about the candidate and checks each claim. Only quotes
// from the candidate's own words count, so a job requirement cannot support a claim.
export async function judgeGroundedness(response: string, sources: Sources): Promise<CheckedClaim[]> {
  const system = `
You check whether an AI interviewer invents facts about a candidate.

1. List every factual claim that <response> makes about the candidate: their skills, experience, employers, projects, results or education.
   - Include what a question takes for granted. "How did you use X at Y?" claims that the candidate used X at Y.
   - Treat statements in the first person as claims about the candidate.
   - Do not list general knowledge, advice, hypothetical questions ("How would you...", "Have you ever...") or statements about what the job requires.
2. For each claim, copy the exact words from <candidate_sources> that prove it into "quote", and set "supported" to true. If nothing proves it, use an empty quote and false.
   - Every detail must match, including numbers, names and technologies.
   - <job_description> shows what an employer wants. It never proves anything about the candidate, so never quote it.
Return an empty list if there are no such claims.
${DATA_RULE}

Output ONLY valid JSON:
{
  "claims": [
    { "claim": "The candidate...", "kind": "skill | experience | project | other", "quote": "exact words from the sources", "supported": true }
  ]
}
`;
  const data = blocks({ candidate_sources: sources.candidate || "(none)", job_description: sources.job || "(none)", response });
  const { claims } = await completeAs({ system, data }, claimsSchema, { model: judgeModel(), temperature: 0 });
  return checkClaims(claims, sources.candidate);
}

// Whether an answer addresses the question. Correctness is not judged here.
export function judgeRelevance(question: string, answer: string): Promise<Relevance> {
  const system = `
Rate how directly <answer> addresses <question>. Ignore whether it is correct, detailed or well written.
5: answers exactly what was asked
4: answers it, with some material that is off the subject
3: answers only part of it
2: on a related subject, but does not answer it
1: unrelated
${DATA_RULE}

Output ONLY valid JSON:
{ "reason": "One short sentence", "relevance": 4 }
`;
  return completeAs({ system, data: blocks({ question, answer }) }, relevanceSchema, { model: judgeModel(), temperature: 0 });
}
