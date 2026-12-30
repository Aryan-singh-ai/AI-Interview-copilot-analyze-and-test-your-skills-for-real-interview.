// Pure calculations. A metric with no data is null, never zero.

const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const mean = (values: number[]) => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null);

// Nearest-rank percentile.
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
}

export type RetrievalScore = {
  precision: number; // share of retrieved passages that are relevant
  bestPrecision: number; // the highest precision possible for this question
  recall: number; // share of the labelled evidence that was retrieved
  reciprocalRank: number; // 1 / rank of the first relevant passage
};

export function scoreRetrieval(retrieved: string[], corpus: string[], evidence: string[]): RetrievalScore {
  const contains = (passage: string, item: string) => normalize(passage).includes(normalize(item));
  const isRelevant = (passage: string) => evidence.some((item) => contains(passage, item));
  const count = retrieved.length;
  const firstRelevant = retrieved.findIndex(isRelevant);
  return {
    precision: count > 0 ? retrieved.filter(isRelevant).length / count : 0,
    bestPrecision: count > 0 ? Math.min(corpus.filter(isRelevant).length, count) / count : 0,
    recall: evidence.filter((item) => retrieved.some((passage) => contains(passage, item))).length / evidence.length,
    reciprocalRank: firstRelevant === -1 ? 0 : 1 / (firstRelevant + 1),
  };
}

// Whether the quote really appears in the sources. "..." may join separate parts.
export function quoteFound(quote: string, sources: string): boolean {
  const parts = quote.split(/\.{3}|…/).map(normalize).filter(Boolean);
  const text = ` ${normalize(sources)} `;
  return parts.length > 0 && parts.every((part) => text.includes(` ${part} `));
}

export type JudgedClaim = { claim: string; kind: "skill" | "experience" | "project" | "other"; supported: boolean; quote: string };
export type CheckedClaim = JudgedClaim & { falseQuote: boolean };

// The judge's word is not enough: a claim only counts as supported if its quote exists.
export function checkClaims(claims: JudgedClaim[], sources: string): CheckedClaim[] {
  return claims.map((claim) => {
    const falseQuote = claim.supported && !quoteFound(claim.quote, sources);
    return { ...claim, supported: claim.supported && !falseQuote, falseQuote };
  });
}

// How well a checker finds bad examples. Precision: how many flagged ones were bad.
// Recall: how many bad ones were flagged.
export function detectionQuality(results: { flagged: boolean; bad: boolean }[]) {
  const flagged = results.filter((result) => result.flagged);
  const bad = results.filter((result) => result.bad);
  const caught = flagged.filter((result) => result.bad).length;
  return {
    accuracy: results.length > 0 ? results.filter((result) => result.flagged === result.bad).length / results.length : null,
    precision: flagged.length > 0 ? caught / flagged.length : null,
    recall: bad.length > 0 ? caught / bad.length : null,
  };
}
