import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell } from "../lib/reports";
import { friendlyMessage, withError } from "../lib/actionErrors";
import { isEmail } from "../lib/turnstile";

test("spreadsheet cells can't start a formula, but negative amounts stay numbers", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("-12.50"), "-12.50");
  assert.equal(csvCell("Jane, Doe"), '"Jane, Doe"');
});

test("our own messages are shown; technical errors get a general one", () => {
  assert.equal(friendlyMessage(new Error("Add at least one line item")), "Add at least one line item");
  class PrismaClientKnownRequestError extends Error {}
  assert.match(friendlyMessage(new PrismaClientKnownRequestError("Unique constraint failed on the fields: (`email`)")), /Something went wrong/);
  assert.match(friendlyMessage("oops"), /Something went wrong/);
});

test("errors go back to the same page, never to another site", () => {
  assert.equal(withError("https://crm.quiet.house/invoices/new?x=1", "crm.quiet.house", "Oops"), "/invoices/new?x=1&error=Oops");
  assert.equal(withError("https://evil.example/phish", "crm.quiet.house", "Oops"), "/dashboard?error=Oops");
  assert.equal(withError(null, "crm.quiet.house", "Oops"), "/dashboard?error=Oops");
});

test("email check", () => {
  assert.ok(isEmail("jane@example.com"));
  assert.ok(!isEmail("jane@example"));
  assert.ok(!isEmail("not an email"));
});
