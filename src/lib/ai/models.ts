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

// Sends one prompt and returns the parsed JSON object, unvalidated.
export async function completeJson(prompt: string): Promise<unknown> {
  const { apiKey, baseURL, llmModel, maxRetries } = getAiConfig();
  try {
    const client = new OpenAI({ apiKey, baseURL, maxRetries, defaultHeaders });
    const completion = await client.chat.completions.create({
      model: llmModel,
      messages: [{ role: "system", content: prompt }],
      response_format: { type: "json_object" },
    });
    return JSON.parse(completion.choices[0]?.message?.content || "{}");
  } catch (error) {
    throw serviceError(error, "AI");
  }
}

export async function completeAs<T extends z.ZodType>(prompt: string, schema: T): Promise<z.infer<T>> {
  const result = schema.safeParse(await completeJson(prompt));
  if (!result.success) throw new ApiError(502, "The AI service returned an incomplete answer. Please try again.", { cause: result.error });
  return result.data;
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
