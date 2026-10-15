/** Built-in client emails. Studios can edit the subject and body (with {{placeholders}}) or turn each off. */
export const EMAIL_TEMPLATES = {
  booking_requested: {
    label: "Booking request received",
    when: "A client requests a session on your online booking page.",
    vars: ["client_name", "room", "address", "date", "time", "end_time"],
    subject: "We received your booking request",
    body: "Hi {{client_name}},\n\nThanks for requesting {{room}} on {{date}}. We'll confirm your session time shortly.\n\nThank you,\n{{sign_off}}",
  },
  booking_confirmed: {
    label: "Session confirmed",
    when: "A booking is set to Confirmed, or its deposit is paid.",
    vars: ["client_name", "room", "address", "date", "time", "end_time"],
    subject: "Your session is confirmed: {{date}}",
    body: "Hi {{client_name}},\n\nYou're booked in {{room}} on {{date}} from {{time}} to {{end_time}}.\n\nSee you then!\n\nThank you,\n{{sign_off}}",
  },
  booking_reminder: {
    label: "Session reminder",
    when: "The day before a confirmed session (sent each morning).",
    vars: ["client_name", "room", "address", "date", "time", "end_time"],
    subject: "Reminder: your session tomorrow",
    body: "Hi {{client_name}},\n\nA reminder that your session in {{room}} starts tomorrow at {{time}}.\n\nThank you,\n{{sign_off}}",
  },
  booking_changed: {
    label: "Session time changed",
    when: "You change the time or studio of a confirmed session and leave \"Email the client\" ticked.",
    vars: ["client_name", "room", "address", "date", "time", "end_time"],
    subject: "Your session time has changed",
    body: "Hi {{client_name}},\n\nYour session is now {{date}} from {{time}} to {{end_time}} in {{room}}.\n\nThank you,\n{{sign_off}}",
  },
  booking_cancelled: {
    label: "Session cancelled",
    when: "A booking is set to Cancelled.",
    vars: ["client_name", "room", "address", "date", "time", "end_time"],
    subject: "Your session has been cancelled",
    body: "Hi {{client_name}},\n\nYour session on {{date}} has been cancelled. Reply to this email to rebook.\n\nThank you,\n{{sign_off}}",
  },
  deposit_requested: {
    label: "Deposit invoice",
    when: "You email a booking's deposit invoice to the client.",
    vars: ["client_name", "date", "amount", "link"],
    subject: "Deposit to hold your session on {{date}}",
    body: "Hi {{client_name}},\n\nTo hold your session on {{date}}, please pay the {{amount}} deposit here:\n{{link}}\n\nThank you,\n{{sign_off}}",
  },
  quote_sent: {
    label: "Quote",
    when: "You click \"Email to client\" on a quote.",
    vars: ["client_name", "number", "total", "link"],
    subject: "Quote {{number}} from {{studio_name}}",
    body: "Hi {{client_name}},\n\nHere's your quote for {{total}}. You can review and accept it here:\n{{link}}\n\nAny questions, just reply.\n\nThank you,\n{{sign_off}}",
  },
  invoice_sent: {
    label: "Invoice",
    when: "You click \"Email to client\" on an invoice.",
    vars: ["client_name", "number", "amount", "due_date", "link"],
    subject: "Invoice {{number}} from {{studio_name}}",
    body: "Hi {{client_name}},\n\nInvoice {{number}} for {{amount}} is due {{due_date}}. You can view and pay it here:\n{{link}}\n\nThank you,\n{{sign_off}}",
  },
  invoice_deposit: {
    label: "Invoice with deposit",
    when: "You click \"Email to client\" on an invoice that asks for a deposit first.",
    vars: ["client_name", "number", "amount", "total", "due_date", "link"],
    subject: "Deposit for invoice {{number}} from {{studio_name}}",
    body: "Hi {{client_name}},\n\nInvoice {{number}} totals {{total}}. To get started, please pay the {{amount}} deposit here:\n{{link}}\n\nThe remaining balance is due {{due_date}} and can be paid from the same link.\n\nThank you,\n{{sign_off}}",
  },
  payment_receipt: {
    label: "Payment receipt",
    when: "A client pays an invoice by card.",
    vars: ["client_name", "number", "amount", "balance", "link"],
    subject: "Payment received: {{number}}",
    body: "Hi {{client_name}},\n\nThanks! We received your payment of {{amount}} for invoice {{number}}. Remaining balance: {{balance}}.\n\n{{link}}\n\nThank you,\n{{sign_off}}",
  },
  lead_received: {
    label: "Web form auto-reply",
    when: "Someone submits one of your web forms.",
    vars: ["client_name", "form_name"],
    subject: "Thanks for reaching out to {{studio_name}}",
    body: "Hi {{client_name}},\n\nThanks for getting in touch. We got your message and will get back to you shortly.\n\nThank you,\n{{sign_off}}",
  },
} as const;

export type TemplateKey = keyof typeof EMAIL_TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(EMAIL_TEMPLATES) as TemplateKey[];
