import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.mjs";
import { triage } from "./triage.mjs";

let server, base;
before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}/api/triage`;
});
after(() => server.close());

const post = (body) =>
  fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body });
const MANUAL = { status: "manual_review", topic: null, draft: null };

test("корректная заявка -> ready", async () => {
  const res = await post(JSON.stringify({ text: "Когда будет доставка?" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, "ready");
  assert.equal(body.topic, "delivery");
  assert.ok(body.draft.trim());
});

for (const [name, raw] of [
  ["пустая строка", JSON.stringify({ text: "" })],
  ["только пробелы", JSON.stringify({ text: "   " })],
  ["нет поля", JSON.stringify({})],
  ["не строка", JSON.stringify({ text: 42 })],
  ["битый JSON", "{text:"],
  ["null", "null"],
]) {
  test(`некорректный ввод (${name}) -> 400`, async () => {
    const res = await post(raw);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { status: "invalid_input" });
  });
}

for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`сбой модели ${marker} -> manual_review`, async () => {
    const started = Date.now();
    const res = await post(JSON.stringify({ text: `Цена? ${marker}` }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), MANUAL);
    assert.ok(Date.now() - started < 1000, "ожидание модели должно быть ограничено");
  });
}

test("таймаут срабатывает, даже если модель игнорирует signal", async () => {
  const hang = () => new Promise(() => {});
  assert.deepEqual(await triage("x", { classify: hang, timeoutMs: 50 }), MANUAL);
});
