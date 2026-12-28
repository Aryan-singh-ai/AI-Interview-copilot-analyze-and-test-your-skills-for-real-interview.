import { existsSync } from "node:fs";
import { startTemporaryServices } from "../tests/helpers/services";

// Uses the AI service from .env, but temporary databases, so your own data is untouched.
export default async function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  if (!process.env.OPENAI_API_KEY) {
    console.error("\nOPENAI_API_KEY is empty. Add your key to .env, then run this again. No report was written.\n");
    process.exit(1);
  }
  return startTemporaryServices();
}
