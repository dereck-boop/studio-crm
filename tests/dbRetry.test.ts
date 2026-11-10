import { test } from "node:test";
import assert from "node:assert/strict";
import { isConnectionError, retryOnConnectionError, withConnectTimeout } from "../lib/dbRetry";

const unreachable = Object.assign(new Error("Can't reach database server at `ep-x-pooler.neon.tech:5432`"), { name: "PrismaClientInitializationError" });

test("connection failures are told apart from real bugs", () => {
  assert.ok(isConnectionError(unreachable));
  assert.ok(isConnectionError({ code: "P1001", message: "" }));
  assert.ok(isConnectionError({ code: "P2024", message: "Timed out fetching a new connection" }));
  assert.ok(!isConnectionError({ code: "P2002", message: "Unique constraint failed" }));
  assert.ok(!isConnectionError(new TypeError("x is undefined")));
  assert.ok(!isConnectionError(null));
});

test("a blip is retried, a bug is not", async () => {
  let calls = 0;
  const ok = await retryOnConnectionError(async () => {
    if (++calls < 3) throw unreachable;
    return "done";
  }, [1, 1, 1]);
  assert.equal(ok, "done");
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(retryOnConnectionError(async () => { calls++; throw new TypeError("bug"); }, [1, 1]), TypeError);
  assert.equal(calls, 1);

  calls = 0;
  await assert.rejects(retryOnConnectionError(async () => { calls++; throw unreachable; }, [1, 1]));
  assert.equal(calls, 3);
});

test("connect_timeout is added only when missing", () => {
  assert.equal(withConnectTimeout("postgresql://u:p@h/db"), "postgresql://u:p@h/db?connect_timeout=15");
  assert.equal(withConnectTimeout("postgresql://u:p@h/db?sslmode=require"), "postgresql://u:p@h/db?sslmode=require&connect_timeout=15");
  assert.equal(withConnectTimeout("postgres://h/db?connect_timeout=30"), "postgres://h/db?connect_timeout=30");
  assert.equal(withConnectTimeout(undefined), undefined);
});
