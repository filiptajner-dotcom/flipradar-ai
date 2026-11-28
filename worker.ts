/**
 * Background worker (run with `npm run worker`). Uses BullMQ on Redis with
 * retries + exponential backoff. Schedules the monitor every 15 minutes
 * (adapters additionally enforce their own minimum poll intervals).
 *
 * Without Redis, deploy on Vercel and use Vercel Cron → /api/cron/monitor.
 */
import { runMonitor } from "./monitor";

async function main() {
  if (!process.env.REDIS_URL) {
    console.error("REDIS_URL is not set. Use the /api/cron/monitor route with Vercel Cron instead.");
    process.exit(1);
  }
  const { Queue, Worker } = (await import("bullmq")) as unknown as typeof import("bullmq");
  const IORedis = ((await import("ioredis")) as unknown as { default: new (u: string, o: object) => unknown }).default;
  const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null }) as never;
  const { supabaseAdmin } = await import("../supabase/server");

  const queue = new Queue("flipradar", { connection, defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 10_000 }, removeOnComplete: 500, removeOnFail: 1000 } });
  await queue.upsertJobScheduler("monitor-every-15m", { every: 15 * 60 * 1000 }, { name: "monitor" });

  const worker = new Worker(
    "flipradar",
    async (job) => {
      if (job.name === "monitor") return runMonitor(supabaseAdmin());
      throw new Error(`Unknown job ${job.name}`);
    },
    { connection, concurrency: 2 },
  );
  worker.on("completed", (job, res) => console.log(`[worker] ${job.name} done`, JSON.stringify(res)));
  worker.on("failed", (job, err) => console.error(`[worker] ${job?.name} failed (attempt ${job?.attemptsMade})`, err.message));
  console.log("[worker] FlipRadar worker started");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
