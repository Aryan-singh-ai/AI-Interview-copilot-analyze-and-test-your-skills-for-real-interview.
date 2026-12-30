import { expect, test } from "vitest";
import { cleanText, extractPdfText, redactContactDetails } from "@/lib/rag/extract";
import { makePdf } from "../helpers/pdf";

const RESUME = ["Jane Sample", "Experience", "Built billing services in Node.js at Example Corp", "Skills", "PostgreSQL and Redis"];

test("extracts text in reading order", async () => {
  const text = await extractPdfText(makePdf(RESUME));
  const positions = RESUME.map((line) => text.indexOf(line));
  expect(positions).not.toContain(-1);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
});

test("joins pages without page markers", async () => {
  const text = await extractPdfText(makePdf([...RESUME], ["Education and a second page of content"]));
  expect(text).toContain("second page");
  expect(text).not.toMatch(/-- \d+ of \d+ --/);
});

test.each([
  ["an empty file", Buffer.alloc(0), /empty/i],
  ["a file that is not a PDF", Buffer.from("hello ".repeat(50)), /not a PDF/i],
  ["a truncated PDF", makePdf(RESUME).subarray(0, 200), /damaged/i],
  ["a PDF with no text", makePdf([""]), /no readable text/i],
])("rejects %s with a clear message", async (_name, file, message) => {
  await expect(extractPdfText(file)).rejects.toMatchObject({ status: 422, message: expect.stringMatching(message) });
});

test("cleaning normalises whitespace but keeps paragraphs", () => {
  expect(cleanText("A\u0000  b\t c\r\n\r\n\r\n\r\nd \u00a0e\n")).toBe("A b c\n\nd e");
});

test("contact details are removed and date ranges are kept", () => {
  const text = redactContactDetails(
    "jane.sample@example.com | +1 (555) 010-9999 | 555-010-1234\nExample Corp 2019 - 2023\n01.2019 - 03.2021\nServed 1200000 users"
  );
  expect(text).toBe(
    "[email removed] | [phone removed] | [phone removed]\nExample Corp 2019 - 2023\n01.2019 - 03.2021\nServed 1200000 users"
  );
});

test("digits inside identifiers are not mistaken for phone numbers", () => {
  const text = "Certificate AB-4829-4123-9017\nBadge 48291234-5678-4abc-9def-001122334455";
  expect(redactContactDetails(text)).toBe(text);
});
