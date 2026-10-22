import type { Studio } from "@prisma/client";
import { Card } from "./ui";

export function GoogleCalendarCard({ studio }: { studio: Studio; flash?: string }) {
  return <Card title="Google Calendar"><p className="text-sm text-gray-600">{studio.googleEmail ?? "Not connected."}</p></Card>;
}
