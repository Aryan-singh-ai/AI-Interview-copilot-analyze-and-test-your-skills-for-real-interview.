import type { RetrievedChunk } from "./vectorStore";

const TYPE_LABELS = { RESUME: "Resume", JOB_DESCRIPTION: "Job description" };

// Turns retrieved chunks into numbered passages the LLM can cite.
export function buildContext(chunks: RetrievedChunk[], maxChars = 6000) {
  const passages: string[] = [];
  const sources: (RetrievedChunk & { number: number })[] = [];
  let length = 0;

  for (const chunk of chunks) {
    const number = sources.length + 1;
    const passage = `[${number}] ${TYPE_LABELS[chunk.documentType]}, ${chunk.section}\n${chunk.text}`;
    if (length + passage.length > maxChars) break;
    length += passage.length;
    passages.push(passage);
    sources.push({ ...chunk, number });
  }

  return {
    hasContext: sources.length > 0,
    text: passages.join("\n\n") || "No relevant information was found in the candidate's documents.",
    sources,
  };
}
