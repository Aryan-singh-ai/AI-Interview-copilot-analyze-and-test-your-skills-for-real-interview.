import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { getInterviewConfig } from "@/lib/config";

// Interview progress lives in its own SQLite file, because Prisma would treat
// LangGraph's tables as schema drift. Shared through globalThis so that every
// route bundle uses one connection.
const globalForCheckpoints = globalThis as unknown as { checkpointer?: SqliteSaver };

export function getCheckpointer(): SqliteSaver {
  return (globalForCheckpoints.checkpointer ??= SqliteSaver.fromConnString(getInterviewConfig().checkpointPath));
}

export function closeCheckpointer() {
  globalForCheckpoints.checkpointer?.db.close();
  globalForCheckpoints.checkpointer = undefined;
}

export async function hasCheckpoint(interviewId: string): Promise<boolean> {
  return (await getCheckpointer().getTuple({ configurable: { thread_id: interviewId } })) !== undefined;
}
