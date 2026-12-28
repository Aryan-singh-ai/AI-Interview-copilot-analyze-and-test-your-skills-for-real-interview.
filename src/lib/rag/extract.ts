import { PasswordException, PDFParse } from "pdf-parse";
import { ApiError } from "@/lib/api/errors";
import { LIMITS } from "@/lib/config";

const PARSE_TIMEOUT_MS = 20_000;

export async function extractPdfText(file: Buffer): Promise<string> {
  if (file.length === 0) throw new ApiError(422, "This file is empty.");
  if (!file.subarray(0, 1024).includes("%PDF-")) throw new ApiError(422, "This file is not a PDF.");

  const parser = new PDFParse({ data: new Uint8Array(file) });
  let timer: NodeJS.Timeout | undefined;
  let text: string;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PDF parsing timed out")), PARSE_TIMEOUT_MS);
    });
    const result = await Promise.race([parser.getText({ first: LIMITS.pdfPages, pageJoiner: "" }), timeout]);
    text = cleanText(result.text);
  } catch (error) {
    if (error instanceof PasswordException) {
      throw new ApiError(422, "This PDF is password-protected. Please upload an unlocked copy.");
    }
    throw new ApiError(422, "This PDF is damaged and could not be read.", { cause: error });
  } finally {
    clearTimeout(timer);
    await parser.destroy().catch(() => {});
  }

  if (!text) throw new ApiError(422, "This PDF contains no readable text. It may be a scanned image.");
  return text;
}

export function cleanText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200d\ufeff]/g, "")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Interviews never need contact details, so they are not embedded or stored.
export function redactContactDetails(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email removed]")
    .replace(/(?<![\w.-])\+?\(?\d[\d ().-]{8,}\d(?![\w-])/g, (match) => {
      const digits = match.replace(/\D/g, "").length;
      const isDateRange = (match.match(/(?:19|20)\d{2}(?!\d)/g) ?? []).length >= 2;
      return digits >= 10 && digits <= 15 && !isDateRange ? "[phone removed]" : match;
    });
}

export function prepareText(raw: string): string {
  const text = redactContactDetails(cleanText(raw));
  if (text.length < LIMITS.minDocumentChars) {
    throw new ApiError(422, `The document is too short. It needs at least ${LIMITS.minDocumentChars} characters of text.`);
  }
  if (text.length > LIMITS.maxDocumentChars) throw new ApiError(413, "The document is too long.");
  return text;
}
