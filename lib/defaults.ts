export const DEFAULT_BOOKING_TYPES = [
  { name: "Tracking", color: "#2f7d6d", sortOrder: 0 },
  { name: "Mixing", color: "#3b82f6", sortOrder: 1 },
  { name: "Mastering", color: "#8b5cf6", sortOrder: 2 },
  { name: "Podcast", color: "#f59e0b", sortOrder: 3 },
  { name: "Rehearsal", color: "#ef4444", sortOrder: 4 },
  { name: "Maintenance", color: "#6b7280", sortOrder: 5 },
];

export const DEFAULT_EMAIL_TEMPLATES = [
  {
    key: "booking_requested",
    subject: "We received your booking request",
    body: "Hi {{client_name}},\n\nThanks for requesting {{room}} on {{date}} at {{time}}. We'll confirm shortly.\n\n{{studio_name}}",
  },
  {
    key: "booking_confirmed",
    subject: "Your session is confirmed: {{date}}",
    body: "Hi {{client_name}},\n\nYou're booked in {{room}} on {{date}} from {{time}} to {{end_time}}.\n\nSee you then,\n{{studio_name}}",
  },
  {
    key: "booking_reminder",
    subject: "Reminder: your session tomorrow",
    body: "Hi {{client_name}},\n\nA reminder that your session in {{room}} starts tomorrow at {{time}}.\n\n{{studio_name}}",
  },
  {
    key: "booking_changed",
    subject: "Your session time has changed",
    body: "Hi {{client_name}},\n\nYour session is now {{date}} from {{time}} to {{end_time}} in {{room}}.\n\n{{studio_name}}",
  },
  {
    key: "booking_cancelled",
    subject: "Your session has been cancelled",
    body: "Hi {{client_name}},\n\nYour session on {{date}} has been cancelled. Reply to this email to rebook.\n\n{{studio_name}}",
  },
];
