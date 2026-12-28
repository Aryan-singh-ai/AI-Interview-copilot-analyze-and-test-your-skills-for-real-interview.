# AI-Interview-copilot-analyze-and-test-your-skills-for-real-interview.
AI Interview Copilot is an interactive platform that analyzes your PDF resume, suggests tailored job roles, and conducts real-time AI-driven mock interviews with adaptive questioning and instant feedback.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

Requires Node.js 22.12 or newer.

1. Install packages: `npm install`
2. Copy `.env.example` to `.env` and fill in `SESSION_SECRET` and `OPENAI_API_KEY`. Add the Gmail values, or set `OTP_DEV_LOG="true"` to print login codes in the server console during development.
3. Create the database: `npm run db:migrate`
4. Start ChromaDB in its own terminal and leave it running: `npm run chroma`

Run the tests with `npm test`. They need no API key and start their own temporary ChromaDB. See [docs/PHASE_2_RAG.md](docs/PHASE_2_RAG.md) for how document search works and [docs/PHASE_3_LANGGRAPH.md](docs/PHASE_3_LANGGRAPH.md) for the interview workflow and [docs/PHASE_4_MEMORY.md](docs/PHASE_4_MEMORY.md) for saved progress.

Measure the quality of the AI output with `npm run evaluate`. This calls the real AI service, so it needs your API key and costs money. See [docs/PHASE_5_EVALUATION.md](docs/PHASE_5_EVALUATION.md).

The dashboard and interview page are described in [docs/PHASE_6_FRONTEND.md](docs/PHASE_6_FRONTEND.md).

Then run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
