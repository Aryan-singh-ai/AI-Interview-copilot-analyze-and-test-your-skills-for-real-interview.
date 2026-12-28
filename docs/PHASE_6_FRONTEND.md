# Phase 6: frontend integration

Connects the RAG, workflow and memory features to the existing pages. The design is unchanged.

## Dashboard

- **Job description:** paste text or choose a PDF. It is processed and indexed like a resume, then
  used by the next interview, whether that starts from the role picker or from a resume.
- **Weekly Progress:** the average answer score for each of the last seven days.
- **Skill Weaknesses:** up to five topics whose latest score is below 6, weakest first. The
  interviewer uses the same limit to choose topics (`src/lib/progress.ts`).
- **View Feedback:** the final report and every answer, in order. It used to show the first answer only.
- A failed history request now shows a message.

Both widgets previously showed made-up numbers.

## Interview page

- Passes the job description to the interview.
- Names the document sections that were given to the AI for each question.
- The question card is no longer squashed when an evaluation or report is shown.

## Fixes in existing code

- The role picker displayed "Frontend Developer" but started a "Software Engineer" interview.
- The history route returned answers in no guaranteed order.
- The last two lint errors, both untyped values, are gone.

## Try it

1. Run `npm run chroma` and, in a second terminal, `npm run dev`.
2. On the dashboard, paste a job description and press **Use This Job Description**.
3. Upload a resume and start an interview from one of the suggested roles.

## Known limits

- A processed job description or resume stays selected until the page is reloaded. The interview
  itself keeps its documents. Saved documents can be listed and deleted through the API only.
- Interviews started from the role picker use the job description but not a resume.
