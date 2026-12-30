import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export type Chunk = { index: number; section: string; text: string };

const HEADINGS = new Set([
  // Resumes
  "summary", "professional summary", "profile", "objective", "career objective", "about", "about me",
  "experience", "work experience", "professional experience", "employment", "employment history", "work history", "internships",
  "education", "academic background", "skills", "technical skills", "key skills", "core competencies", "technologies",
  "projects", "personal projects", "academic projects", "certifications", "certificates", "achievements", "awards",
  "publications", "languages", "volunteering", "leadership", "interests",
  // Job descriptions
  "about the role", "about the job", "about us", "job description", "overview", "responsibilities", "key responsibilities",
  "what you will do", "what you'll do", "requirements", "qualifications", "required qualifications", "minimum qualifications",
  "preferred qualifications", "required skills", "preferred skills", "nice to have", "who you are", "benefits", "what we offer",
]);

function headingOf(line: string): string | null {
  const name = line.replace(/^#+ */, "").replace(/ *:$/, "").replace(/’/g, "'").trim();
  if (!HEADINGS.has(name.toLowerCase())) return null;
  return name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name;
}

// Splits at document headings first, so a chunk never mixes, say, education with
// skills, then splits long sections at paragraph, line and sentence boundaries.
export async function chunkDocument(
  text: string,
  { chunkSize, chunkOverlap }: { chunkSize: number; chunkOverlap: number }
): Promise<Chunk[]> {
  const sections: { name: string; lines: string[]; headed: boolean }[] = [{ name: "General", lines: [], headed: false }];
  for (const line of text.split("\n")) {
    const name = headingOf(line);
    if (name) sections.push({ name, lines: [], headed: true });
    else sections[sections.length - 1].lines.push(line);
  }

  const chunks: Chunk[] = [];
  for (const { name, lines, headed } of sections) {
    const body = lines.join("\n").trim();
    if (!body) continue;
    // Every chunk repeats its heading, so it still makes sense on its own.
    const prefix = headed ? `${name}\n` : "";
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: chunkSize - prefix.length,
      chunkOverlap,
      separators: ["\n\n", "\n", ". ", " ", ""],
    });
    for (const part of await splitter.splitText(body)) {
      chunks.push({ index: chunks.length, section: name, text: prefix + part });
    }
  }
  return chunks;
}
