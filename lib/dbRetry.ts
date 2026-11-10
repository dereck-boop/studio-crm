/**
 * Helpers for riding out a database that is briefly unreachable. On Neon's free plan the database
 * sleeps after a few idle minutes and takes a moment to wake, and the pooler occasionally drops a
 * connection; both show up as "Can't reach database server" and fix themselves seconds later.
 * No Prisma import here, so the tests can load this without a generated client.
 */

// P1001 can't reach server, P1002 timed out, P1008 operation timed out, P1017 server closed the connection,
// P2024 timed out waiting for a pool connection.
const CONNECTION_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

/** True for errors that mean "couldn't talk to the database right now" rather than a bug or bad data. */
export function isConnectionError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; code?: string; errorCode?: string; message?: string };
  if (err.name === "PrismaClientInitializationError") return true;
  if (CONNECTION_CODES.has(err.code ?? "") || CONNECTION_CODES.has(err.errorCode ?? "")) return true;
  return /can't reach database server|connection (?:terminated|refused|reset)|server has closed the connection|ECONNRESET|ETIMEDOUT/i.test(err.message ?? "");
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs fn, retrying after each delay (ms) when the database couldn't be reached. Other errors throw at once. */
export async function retryOnConnectionError<T>(fn: () => Promise<T>, delays = [2000, 5000, 10000]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!isConnectionError(e) || attempt >= delays.length) throw e;
      console.warn(`Database unreachable, retrying in ${delays[attempt]}ms`, (e as Error).message);
      await wait(delays[attempt]!);
    }
  }
}

/**
 * Adds connect_timeout=15 (seconds) to a Postgres URL that doesn't set one. Prisma's default is 5,
 * which a sleeping Neon database can miss while it wakes up. A value already in the URL wins.
 */
export function withConnectTimeout(url: string | undefined, seconds = 15): string | undefined {
  if (!url || !/^postgres(?:ql)?:\/\//i.test(url) || /[?&]connect_timeout=/i.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connect_timeout=${seconds}`;
}
