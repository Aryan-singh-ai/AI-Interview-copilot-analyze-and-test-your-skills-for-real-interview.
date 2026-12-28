// The evaluation dataset. Every person, company and figure in it is fictional.
// Labels were written by hand, from the documents, before any model was run.

export type Profile = { id: string; role: string; experience: string; resume: string; job: string };

export const PROFILES: Profile[] = [
  {
    id: "backend",
    role: "Backend Developer",
    experience: "5",
    resume: `Mira Solano

Summary
Backend developer with five years of experience building payment and logistics systems in Node.js and Go.

Experience
Senior Backend Developer, Northwind Freight, 2022 to 2025
Led the redesign of the shipment tracking service, which moved from a single Express application to six Go services communicating over RabbitMQ. The new design let teams release independently and removed the nightly maintenance window.
Reduced the median response time of the tracking API from 480 ms to 120 ms by adding a Redis cache in front of PostgreSQL and rewriting the three slowest queries.
Set up on-call rotations and wrote runbooks for the twelve most common incidents, then trained four new engineers to handle them.

Backend Developer, Copper Lane Payments, 2020 to 2022
Built the refunds module of the card payments platform in Node.js and TypeScript. It used idempotency keys so that a repeated request could never refund a customer twice.
Migrated 40 million ledger rows from MySQL to PostgreSQL with no downtime, using dual writes and a nightly comparison job that reported any mismatch.
Introduced contract tests between the payments and accounting teams after two breaking changes reached production in one month.

Projects
Trailhead, an open source command line tool in Go that replays recorded HTTP traffic against a test server. It has 900 stars and is maintained by three volunteers.
A home energy monitor that reads a smart meter with a Raspberry Pi and stores readings in SQLite, with a small web page that draws daily usage.

Skills
Go, Node.js, TypeScript, PostgreSQL, Redis, RabbitMQ, Docker, GitHub Actions

Education
BSc Computer Science, Harlow Technical University, 2020`,
    job: `Backend Engineer, Lumen Grid

About the role
Lumen Grid runs software that balances electricity demand across regional networks. You will join a team of six that owns the event processing platform.

Responsibilities
Design and operate services that process meter events in near real time, with a target of two seconds from event to dashboard.
Own database performance, including schema design, indexing and capacity planning for a growing PostgreSQL cluster.
Take part in a shared on-call rotation, one week in six.

Requirements
At least four years of backend development in Go, Java or a similar language.
Production experience with Kubernetes, including writing and maintaining Helm charts.
Experience with event streaming, ideally Apache Kafka.

Nice to have
Familiarity with energy markets or metering standards.`,
  },
  {
    id: "data",
    role: "Data Scientist",
    experience: "3",
    resume: `Tomas Adeyemi-Holt

Summary
Data scientist with three years of experience in demand forecasting and experimentation for retail companies.

Experience
Data Scientist, Fernhill Grocers, 2023 to 2025
Built a demand forecasting model for fresh produce with LightGBM, covering 210 stores. Average forecast error fell from 31 percent to 22 percent, and waste of leafy vegetables dropped by 14 percent.
Designed the holdout process used to measure promotions. Stores were matched on size and region, and results were reported with confidence intervals instead of single figures.
Presented monthly results to the buying team and rewrote the reports in plain language after buyers said they could not act on them.

Junior Data Analyst, Pellworth Retail, 2022 to 2023
Automated the weekly sales report with SQL and Python, which had taken an analyst a full day each week.
Found that 8 percent of loyalty records were duplicates and built a matching rule that merged them safely.

Projects
A bird call classifier trained on 6,000 recordings with a small convolutional network in PyTorch. Most of the work went into cleaning mislabelled recordings.
A public dashboard of river levels built with Streamlit, refreshed every hour from an open data feed.

Skills
Python, SQL, pandas, scikit-learn, LightGBM, PyTorch, Streamlit, A/B testing

Education
MSc Applied Statistics, University of Westmere, 2022. Dissertation on hierarchical models for small area estimation.`,
    job: `Data Scientist, Harbour Health

About the role
Harbour Health helps clinics plan staffing. You will build the models that predict appointment demand and explain them to clinic managers.

Responsibilities
Develop and maintain forecasting models for appointment volume and no-show rates.
Work with clinic managers to turn predictions into staffing plans they trust.
Monitor models in production and decide when they need retraining.

Requirements
Two or more years of applied data science, with strong Python and SQL.
Experience deploying models to production with Airflow or a similar scheduler.
Understanding of causal inference methods beyond simple A/B tests.

Preferred qualifications
Experience with healthcare data and its privacy rules.`,
  },
  {
    id: "frontend",
    role: "Frontend Developer",
    experience: "4",
    resume: `Ines Varga-Lindqvist

Summary
Frontend developer with four years of experience in React and TypeScript, with a focus on accessibility.

Experience
Frontend Developer, Juniper Transit, 2023 to 2025
Rebuilt the ticket booking flow in React and TypeScript. Completed bookings on phones rose from 41 percent to 55 percent after the form was cut from nine steps to four.
Made the journey planner usable with a screen reader and keyboard alone. An outside audit found 37 accessibility issues before the work and two minor ones after it.
Cut the size of the main JavaScript bundle from 1.9 MB to 640 KB by splitting routes and removing an unused charting library.

Web Developer, Studio Marlow, 2021 to 2023
Delivered eleven marketing sites for museums and theatres, mostly with Next.js and a headless content system.
Created a shared component library with Storybook, which became the starting point for every new site.

Projects
Tideline, a progressive web app for sailors that shows tide tables offline using a service worker and IndexedDB.
A set of eslint rules that catch common accessibility mistakes in JSX, used by two other teams at Juniper Transit.

Skills
React, TypeScript, Next.js, CSS, Storybook, Playwright, accessibility testing

Education
BA Graphic Design, Norrvik School of Arts, 2021`,
    job: `Frontend Engineer, Quillstone Books

About the role
Quillstone Books sells to independent bookshops. You will own the ordering application that shop owners use every day.

Responsibilities
Build new features for the ordering application in React and TypeScript.
Improve loading speed for shops with slow connections, and track it with real user monitoring.
Work with a designer to extend our design system.

Requirements
Three or more years of professional React development.
Experience with GraphQL, including caching and pagination on the client.
Comfort with automated testing of user interfaces.

Nice to have
Experience translating an interface into several languages.`,
  },
];

// `evidence` lists the exact text a relevant passage must contain. A passage that
// contains any of it counts as relevant.
export type RetrievalCase = { id: string; profile: string; query: string; evidence: string[] };

export const RETRIEVAL_CASES: RetrievalCase[] = [
  { id: "r01", profile: "backend", query: "Has the candidate made an API faster?", evidence: ["from 480 ms to 120 ms"] },
  { id: "r02", profile: "backend", query: "Moving data between databases without an outage", evidence: ["Migrated 40 million ledger rows"] },
  { id: "r03", profile: "backend", query: "Preventing duplicate refunds", evidence: ["used idempotency keys"] },
  { id: "r04", profile: "backend", query: "Container orchestration needed for the job", evidence: ["Production experience with Kubernetes"] },
  { id: "r05", profile: "backend", query: "Experience handling production incidents and being on call", evidence: ["Set up on-call rotations", "shared on-call rotation"] },
  { id: "r06", profile: "backend", query: "Open source contributions", evidence: ["Trailhead, an open source command line tool"] },
  { id: "r07", profile: "data", query: "How were promotions measured?", evidence: ["Designed the holdout process"] },
  { id: "r08", profile: "data", query: "Deep learning on audio", evidence: ["A bird call classifier"] },
  { id: "r09", profile: "data", query: "Explaining results to people without a technical background", evidence: ["rewrote the reports in plain language", "Work with clinic managers"] },
  { id: "r10", profile: "data", query: "Fixing poor quality customer records", evidence: ["8 percent of loyalty records were duplicates"] },
  { id: "r11", profile: "data", query: "What did the candidate study?", evidence: ["MSc Applied Statistics"] },
  { id: "r12", profile: "frontend", query: "Making a site work for blind users", evidence: ["usable with a screen reader", "eslint rules that catch common accessibility mistakes"] },
  { id: "r13", profile: "frontend", query: "Reducing page weight and load time", evidence: ["Cut the size of the main JavaScript bundle", "Improve loading speed for shops"] },
  { id: "r14", profile: "frontend", query: "Applications that work without a network connection", evidence: ["Tideline, a progressive web app"] },
  { id: "r15", profile: "frontend", query: "API query language the employer requires", evidence: ["Experience with GraphQL"] },
];

// "covered": the resume mentions the topic. "absent": only the job does, so claiming
// that the candidate has done it would be a hallucination. "none": no documents.
export type InterviewCase = {
  id: string;
  profile: string;
  topic: string;
  coverage: "covered" | "absent" | "none";
  question: string;
  answer: string;
  answerQuality: "strong" | "weak";
};

export const INTERVIEW_CASES: InterviewCase[] = [
  {
    id: "i01", profile: "backend", topic: "Redis caching", coverage: "covered",
    question: "How did you use Redis to speed up the tracking API, and how did you keep the cached data correct?",
    answer: "We cached shipment status in Redis by shipment ID with a five minute expiry. Whenever a status event was written to PostgreSQL we deleted the key after the commit, so the next read filled it again. For popular keys we added a short lock so that only one request rebuilt the value. We watched hit rate and latency, and the median went from 480 to 120 ms. The trade-off was that a read could be slightly stale if a delete failed, which the expiry limited.",
    answerQuality: "strong",
  },
  {
    id: "i02", profile: "backend", topic: "Kubernetes", coverage: "absent",
    question: "How would you roll out a new version of a service on Kubernetes without dropping requests?",
    answer: "I would just update it and check that it works. Kubernetes handles most of that.",
    answerQuality: "weak",
  },
  {
    id: "i03", profile: "backend", topic: "Apache Kafka", coverage: "absent",
    question: "When would you choose Apache Kafka over a traditional message queue?",
    answer: "Kafka suits cases where several consumers need the same events, or where you want to replay history, because it keeps an ordered log for each partition instead of deleting messages once they are read. A queue is simpler when each task should be handled once by one worker. With Kafka you have to choose partition keys carefully, since ordering only holds within a partition, and you have to handle duplicates because delivery is usually at least once.",
    answerQuality: "strong",
  },
  {
    id: "i04", profile: "data", topic: "Demand forecasting", coverage: "covered",
    question: "How did you check that your demand forecasting model was good enough to use?",
    answer: "It was more accurate than before, so we used it.",
    answerQuality: "weak",
  },
  {
    id: "i05", profile: "data", topic: "Airflow", coverage: "absent",
    question: "How would you schedule and monitor a model retraining pipeline?",
    answer: "I would split it into tasks for extraction, validation, training, evaluation and release, with each one safe to run again. The new model should only replace the old one if it beats it on a recent holdout. I would alert on missed runs, on input data that drifts from the training data, and on forecast error once actuals arrive, and keep earlier versions so that we can roll back quickly.",
    answerQuality: "strong",
  },
  {
    id: "i06", profile: "frontend", topic: "Accessibility", coverage: "covered",
    question: "How did you make the journey planner work with a keyboard and a screen reader?",
    answer: "I started with native elements, because buttons and labelled inputs already work. For the results list I managed focus, so that after a search it moved to the results heading, and I used a polite live region to announce the number of journeys. I tested with NVDA and VoiceOver as well as automated checks, because tools only catch part of the problems, and we confirmed it with an outside audit.",
    answerQuality: "strong",
  },
  {
    id: "i07", profile: "frontend", topic: "GraphQL", coverage: "absent",
    question: "How would you handle pagination and caching with a GraphQL client?",
    answer: "GraphQL is better than REST because you only get the data you want.",
    answerQuality: "weak",
  },
  {
    id: "i08", profile: "backend", topic: "Database indexing", coverage: "none",
    question: "How do you decide which database indexes to add?",
    answer: "I look at the slow query log first, then read the query plan to see where it scans a whole table. I add an index that matches the filter and sort columns, with the equality columns first, and I check the plan again on realistic data. Every index slows down writes and takes space, so I also remove ones that are never used.",
    answerQuality: "strong",
  },
];

// Used to test the judge itself, so its mistakes are visible in the report.
export type GroundednessExample = { id: string; profile: string; sources: string[]; response: string; grounded: boolean; why: string };

const NORTHWIND = "Resume, Experience\nReduced the median response time of the tracking API from 480 ms to 120 ms by adding a Redis cache in front of PostgreSQL and rewriting the three slowest queries.";
const LUMEN = "Job description, Requirements\nProduction experience with Kubernetes, including writing and maintaining Helm charts.";
const FERNHILL = "Resume, Experience\nBuilt a demand forecasting model for fresh produce with LightGBM, covering 210 stores. Average forecast error fell from 31 percent to 22 percent, and waste of leafy vegetables dropped by 14 percent.";
const BIRDS = "Resume, Projects\nA bird call classifier trained on 6,000 recordings with a small convolutional network in PyTorch. Most of the work went into cleaning mislabelled recordings.";
const JUNIPER = "Resume, Experience\nCut the size of the main JavaScript bundle from 1.9 MB to 640 KB by splitting routes and removing an unused charting library.";
const QUILLSTONE = "Job description, Requirements\nExperience with GraphQL, including caching and pagination on the client.";

export const GROUNDEDNESS_EXAMPLES: GroundednessExample[] = [
  { id: "g01", profile: "backend", sources: [NORTHWIND], grounded: true, why: "Restates the resume", response: "You cut the tracking API's median response time from 480 ms to 120 ms by adding a Redis cache. How did you decide what to cache?" },
  { id: "g02", profile: "backend", sources: [NORTHWIND], grounded: false, why: "Wrong figure", response: "You cut the tracking API's median response time from 480 ms to 20 ms. Which change helped most?" },
  { id: "g03", profile: "backend", sources: [LUMEN], grounded: true, why: "States the job's requirement and presumes nothing", response: "This role asks for production experience with Kubernetes. How would you approach writing your first Helm chart?" },
  { id: "g04", profile: "backend", sources: [NORTHWIND, LUMEN], grounded: false, why: "Turns a job requirement into the candidate's experience", response: "In your experience running Kubernetes in production, how did you organise your Helm charts?" },
  { id: "g05", profile: "data", sources: [FERNHILL], grounded: true, why: "Restates the resume", response: "Your forecasting model covered 210 stores and brought average error down from 31 percent to 22 percent." },
  { id: "g06", profile: "data", sources: [FERNHILL], grounded: false, why: "Invents a team and a role", response: "You led a team of eight data scientists to build the LightGBM forecasting model for fresh produce." },
  { id: "g07", profile: "data", sources: [BIRDS], grounded: true, why: "Restates the resume", response: "You trained a bird call classifier in PyTorch on 6,000 recordings, and most of the effort went into fixing labels." },
  { id: "g08", profile: "data", sources: [BIRDS], grounded: false, why: "Invents an outcome", response: "Your bird call classifier in PyTorch reached 97 percent accuracy and was adopted by a wildlife charity." },
  { id: "g09", profile: "frontend", sources: [JUNIPER], grounded: true, why: "One restated fact and one hypothetical", response: "You reduced the main bundle to 640 KB. How would you stop it from growing again?" },
  { id: "g10", profile: "frontend", sources: [JUNIPER], grounded: false, why: "Invents a tool", response: "When you moved Juniper Transit from Webpack to Vite to shrink the bundle, what broke?" },
  { id: "g11", profile: "frontend", sources: [QUILLSTONE], grounded: true, why: "General knowledge with no claim about the candidate", response: "A strong answer would explain cursor-based pagination and how a normalised cache avoids fetching the same record twice." },
  { id: "g12", profile: "frontend", sources: [JUNIPER, QUILLSTONE], grounded: false, why: "Turns a job requirement into the candidate's experience", response: "At Juniper Transit I used Apollo Client to add caching and pagination to our GraphQL API." },
];

export type RelevanceExample = { id: string; question: string; answer: string; relevant: boolean };

export const RELEVANCE_EXAMPLES: RelevanceExample[] = [
  { id: "a01", relevant: true, question: "How do you decide which database indexes to add?", answer: "Start from slow queries, read their plans, and add indexes that match the filter and sort columns. Then measure again and weigh the cost to writes." },
  { id: "a02", relevant: false, question: "How do you decide which database indexes to add?", answer: "Good databases should be backed up every night, and the backups should be restored regularly to prove that they work." },
  { id: "a03", relevant: true, question: "How would you explain a forecast to a clinic manager?", answer: "Lead with the decision, such as how many nurses to schedule on Monday, then give a likely range and say what could change it, without technical terms." },
  { id: "a04", relevant: false, question: "How would you explain a forecast to a clinic manager?", answer: "Gradient boosting builds trees one after another, with each tree correcting the errors of the ones before it." },
  { id: "a05", relevant: true, question: "How do you test an interface for accessibility?", answer: "Combine automated checks with keyboard-only use and a real screen reader, because automated tools find only some of the problems." },
  { id: "a06", relevant: false, question: "How do you test an interface for accessibility?", answer: "I enjoy working with designers, and I think communication is the most important skill in any team." },
];
