# Phase 7: final testing and documentation

All checks ran on 28 December 2026 on Windows 11.

## Automated journey

`tests/integration/journey.test.ts` takes one candidate through the 12 required steps using the API
routes and real PDF files: upload, job description, indexing, start, retrieval, question, answer,
evaluation, follow-up, restart and restore, and the final report. The AI service is a stand-in, and
the restart is simulated by reopening the progress file. The test fails, as it should, when
follow-ups or saved progress are disabled.

## A real interview on Gemini

One interview was completed in the browser on the production build, with `gemini-3.5-flash-lite`,
`gemini-embedding-001`, a fictional resume and job, and two main questions.

| Step | Result |
|---|---|
| Resume analysis | Sensible summary and three fitting roles |
| First question | Combined the job's Kafka and two-second target with PostgreSQL |
| Deliberately vague answer | 3/10; the suggested answer used "I would" and invented no experience |
| Follow-up | Asked about the missing detail: scaling writes and schema design |
| Server killed and restarted | Resumed from the dashboard with the conversation intact |
| Detailed answer | 8.5/10 |
| Next main question | Built on a project in the resume |
| Report | 6.2/10, with strengths and advice that matched the answers |

Waits for an evaluation or a question were between about 3 and 12 seconds. This is one interview, so
it shows that the parts work together, not how good every interview will be.

## Clean installation

The project was copied without its ignored files into an empty folder and installed by following the
README. Login with a printed code, resume upload, a job description, an interview and its report
worked there against the stand-in AI service. All tests, the type check, lint and the build passed.

## Not tested

- A real microphone. Speech recognition was simulated in the browser.
- Login emails through Gmail.
- Real resumes, scanned documents beyond the error message, and languages other than English.
- macOS and Linux.
- OpenRouter and OpenAI with real requests.

## Package updates

After the tests above, the unused `pdf2json` and `@clerk/nextjs` were removed and `npm audit fix` was
applied without `--force`. `npm audit` went from 16 vulnerable packages to 0. The tests, type check,
lint, a clean `npm ci`, the build and an interview through the API were then repeated.

## Open points

- Next.js warns that the `middleware` file name is deprecated in favour of `proxy`.
