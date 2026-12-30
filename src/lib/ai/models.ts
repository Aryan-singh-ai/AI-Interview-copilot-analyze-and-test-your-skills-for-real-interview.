import { OpenAIEmbeddings } from "@langchain/openai";
import OpenAI from "openai";
import type { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { getAiConfig } from "@/lib/config";

const defaultHeaders = {
  "HTTP-Referer": "http://localhost:3000",
  "X-Title": "InterviewPilot AI",
};

function serviceError(error: unknown, service: string): ApiError {
  const status = (error as { status?: number }).status;
  if (status === 429) return new ApiError(503, `The ${service} service is busy. Please try again shortly.`, { cause: error });
  if (status === 401) return new ApiError(502, `The ${service} service rejected the API key. Check OPENAI_API_KEY.`, { cause: error });
  return new ApiError(502, `The ${service} service failed. Please try again.`, { cause: error });
}

// Instructions go in `system`. Anything written by a user goes in `data`.
export type Prompt = { system: string; data: string };

type Options = { model?: string; temperature?: number };

async function completeJson({ system, data }: Prompt, { model, temperature }: Options): Promise<unknown> {
  const { apiKey, baseURL, llmModel, maxRetries } = getAiConfig();
  let content: string;
  try {
    const client = new OpenAI({ apiKey, baseURL, maxRetries, timeout: 60_000, defaultHeaders });
    const completion = await client.chat.completions.create({
      model: model ?? llmModel,
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: data },
      ],
      response_format: { type: "json_object" },
    });
    content = completion.choices[0]?.message?.content ?? "";
  } catch (error) {
    throw serviceError(error, "AI");
  }
  try {
    return JSON.parse(content);
  } catch {
    return null; // fails validation in completeAs
  }
}

// Returns a validated answer, asking once more if the first reply is malformed.
export async function completeAs<T extends z.ZodType>(prompt: Prompt, schema: T, options: Options = {}): Promise<z.infer<T>> {
  let cause: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = schema.safeParse(await completeJson(prompt, options));
    if (result.success) return result.data;
    cause = result.error;
  }
  throw new ApiError(502, "The AI service returned an invalid answer. Please try again.", { cause });
}

function embeddings() {
  const { apiKey, baseURL, embeddingModel, maxRetries } = getAiConfig();
  return new OpenAIEmbeddings({
    apiKey,
    model: embeddingModel,
    maxRetries,
    timeout: 30_000,
    batchSize: 100,
    encodingFormat: "float",
    configuration: { baseURL, defaultHeaders },
  });
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  try {
    return await embeddings().embedDocuments(texts);
  } catch (error) {
    throw serviceError(error, "embedding");
  }
}

export async function embedQuery(text: string): Promise<number[]> {
  try {
    return await embeddings().embedQuery(text);
  } catch (error) {
    throw serviceError(error, "embedding");
  }
}
