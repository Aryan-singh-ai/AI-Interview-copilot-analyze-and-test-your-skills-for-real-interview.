import { describe, expect, test } from "vitest";
import { nextTopic, routeAfterAnswer, routeNext, routeStart } from "@/lib/interview/routing";
import { initialState, type InterviewState, type Turn } from "@/lib/interview/state";

const state = (changes: Partial<InterviewState> = {}): InterviewState => ({
  ...initialState({
    userId: "u", interviewId: "i", role: "Backend Developer", experience: "3", difficulty: "medium",
    questionTarget: 2, resumeDocumentId: null, jobDocumentId: null,
  }),
  ...changes,
});
const turn = (changes: Partial<Turn> = {}): Turn => ({
  question: "Q", topic: "SQL", isFollowUp: false, answer: "A",
  evaluation: { score: 7, strengths: [], weaknesses: [], improvedAnswer: "I", needsFollowUp: false }, ...changes,
});
const vague = { score: 3, strengths: [], weaknesses: [], improvedAnswer: "I", needsFollowUp: true };
const resumeAnalysis = { summary: "", skills: ["Redis", "Kubernetes"], projects: ["Billing service"] };
const jobAnalysis = { summary: "", requirements: ["kubernetes", "Terraform"] };

describe("start", () => {
  test("without documents, goes straight to a question", () => expect(routeStart(state())).toEqual(["generateQuestion"]));
  test("analyses only what is missing", () => {
    expect(routeStart(state({ resumeDocumentId: "r", jobDocumentId: "j" }))).toEqual(["analyzeResume", "analyzeJob"]);
    expect(routeStart(state({ resumeDocumentId: "r", resumeAnalysis, jobDocumentId: "j" }))).toEqual(["analyzeJob"]);
    expect(routeStart(state({ resumeDocumentId: "r", resumeAnalysis }))).toEqual(["retrieveContext"]);
  });
});

describe("after an answer", () => {
  test("an answer is evaluated", () => expect(routeAfterAnswer(state({ pendingAnswer: "A" }))).toBe("evaluateAnswer"));
  test("a skipped question moves on", () => {
    expect(routeAfterAnswer(state({ turns: [turn({ answer: null, evaluation: null })] }))).toBe("generateQuestion");
  });
});

describe("next step", () => {
  test("a vague answer gets one follow-up, not two", () => {
    expect(routeNext(state({ turns: [turn({ evaluation: vague })] }))).toBe("generateFollowUp");
    expect(routeNext(state({ turns: [turn({ evaluation: vague }), turn({ isFollowUp: true, evaluation: vague })] }))).toBe("generateQuestion");
  });
  test("retrieves context first when there are documents", () => {
    expect(routeNext(state({ jobDocumentId: "j", turns: [turn()] }))).toBe("retrieveContext");
  });
  test("follow-ups do not use up the question target", () => {
    expect(routeNext(state({ turns: [turn(), turn({ isFollowUp: true })] }))).toBe("generateQuestion");
    expect(routeNext(state({ turns: [turn(), turn({ isFollowUp: true }), turn()] }))).toBe("generateFeedback");
  });
  test("a vague final answer still gets its follow-up before the report", () => {
    expect(routeNext(state({ turns: [turn(), turn({ evaluation: vague })] }))).toBe("generateFollowUp");
  });
});

describe("finishing early", () => {
  test("goes to the report even when a follow-up is due", () => {
    expect(routeNext(state({ finished: true, turns: [turn({ evaluation: vague })] }))).toBe("generateFeedback");
  });
});

describe("topic choice", () => {
  test("alternates job requirements and resume topics, without repeats", () => {
    const seen: (string | null)[] = [];
    let current = state({ resumeAnalysis, jobAnalysis });
    for (let i = 0; i < 5; i++) {
      const topic = nextTopic(current);
      seen.push(topic);
      if (topic) current = { ...current, turns: [...current.turns, turn({ topic })] };
    }
    expect(seen).toEqual(["kubernetes", "Billing service", "Terraform", "Redis", null]);
  });

  test("puts topics that need work first and proven ones last", () => {
    const memory = { strongTopics: ["Kubernetes"], weakTopics: ["redis"], previousQuestions: [] };
    const seen: (string | null)[] = [];
    let current = state({ resumeAnalysis, jobAnalysis, memory });
    for (let i = 0; i < 4; i++) {
      const topic = nextTopic(current);
      seen.push(topic);
      current = { ...current, turns: [...current.turns, turn({ topic: topic! })] };
    }
    expect(seen).toEqual(["Redis", "Billing service", "Terraform", "kubernetes"]);
  });
});
