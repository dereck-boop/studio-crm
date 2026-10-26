import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { reportError } from "./alerts";

/**
 * The message a person should see for an error thrown in a server action. Our own checks throw
 * plain Errors written for people ("Add at least one line item"); anything else (database, Stripe,
 * a bug) gets a general message instead of technical details.
 */
export function friendlyMessage(e: unknown) {
  if (e instanceof Error && e.constructor === Error && e.message) return e.message.slice(0, 300);
  return "Something went wrong. Please try again, and if it keeps happening let the studio know.";
}

/** The page the form was sent from, with ?error=<message>, so it can show what went wrong. */
export function withError(referer: string | null, host: string | null, message: string) {
  let target = "/dashboard";
  try {
    if (referer) {
      const u = new URL(referer);
      if (!host || u.host === host) {
        u.searchParams.delete("error");
        u.searchParams.set("error", message);
        target = `${u.pathname}${u.search}`;
      }
    }
  } catch {
    // A malformed referer just falls back to the dashboard.
  }
  if (target === "/dashboard") target = `/dashboard?error=${encodeURIComponent(message)}`;
  return target;
}

/**
 * Wraps a server action so a thrown error shows up as a message on the same page instead of
 * Next.js's "This page couldn't load" screen (which hides the message in production).
 * redirect() and notFound() still work as usual.
 */
export function safe<A extends unknown[], R>(fn: (...args: A) => Promise<R>, name = fn.name) {
  return async (...args: A): Promise<R> => {
    try {
      return await fn(...args);
    } catch (e) {
      unstable_rethrow(e);
      const message = friendlyMessage(e);
      // Our own "please fill in…" checks are expected; anything else is a real failure worth an alert.
      if (!(e instanceof Error && e.constructor === Error)) {
        console.error(`Action ${name} failed`, e);
        await reportError(`Action ${name} failed`, e).catch(() => {});
      }
      const h = await headers();
      redirect(withError(h.get("referer"), h.get("host"), message));
    }
  };
}
