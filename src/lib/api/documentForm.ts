import { ApiError } from "@/lib/api/errors";
import { LIMITS } from "@/lib/config";
import { extractPdfText } from "@/lib/rag/extract";

const FORM_OVERHEAD_BYTES = 1024 * 1024; // room for pasted text and form boundaries
const TOO_LARGE = `Files must be ${LIMITS.uploadBytes / 1024 / 1024} MB or smaller.`;

export async function readForm(req: Request): Promise<FormData> {
  if (Number(req.headers.get("content-length")) > LIMITS.uploadBytes + FORM_OVERHEAD_BYTES) throw new ApiError(413, TOO_LARGE);
  try {
    return await req.formData();
  } catch {
    throw new ApiError(400, "Expected a form upload.");
  }
}

// Reads an uploaded PDF from `field`, or pasted text from "text".
export async function readDocument(form: FormData, field: string): Promise<{ filename: string; text: string }> {
  const file = form.get(field);
  if (file instanceof File) {
    if (file.size > LIMITS.uploadBytes) throw new ApiError(413, TOO_LARGE);
    return { filename: file.name.slice(0, 200), text: await extractPdfText(Buffer.from(await file.arrayBuffer())) };
  }
  const text = form.get("text");
  if (typeof text === "string" && text) return { filename: "Pasted text", text };
  throw new ApiError(400, "No file uploaded");
}
