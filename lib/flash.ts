import type { SendResult } from "./email";

/** Query string reporting an email result back to the page that sent it. */
export function emailFlash(result: SendResult, to: string | null | undefined) {
  return result.sent ? `?emailed=${encodeURIComponent(to ?? "")}` : `?email_error=${encodeURIComponent(result.error ?? "unknown error")}`;
}
