const test = require("node:test");
const assert = require("node:assert/strict");
const { decodeHeader, extractMessageText, geminiErrorMessage, normalizeAnalysis } = require("./server");

test("decodes encoded mail headers", () => {
  const encoded = `=?UTF-8?B?${Buffer.from("Întâlnire importantă").toString("base64")}?=`;
  assert.equal(decodeHeader(encoded), "Întâlnire importantă");
});

test("extracts readable text without HTML script contents", () => {
  const html = "<p>Bună!</p><script>window.location='bad'</script><p>Confirmă până vineri.</p>";
  const payload = {
    mimeType: "text/html",
    body: { data: Buffer.from(html).toString("base64url") }
  };
  assert.equal(extractMessageText(payload), "Bună!\nConfirmă până vineri.");
});

test("normalizes AI priority and requires a result for every email", () => {
  const email = { id: "mail-1", subject: "Termen azi", sender: "Ana" };
  const result = normalizeAnalysis({
    summary: "Răspunde Anei astăzi.",
    emails: [{ id: "mail-1", score: 120, important: true, needsReply: true, reason: "Termen apropiat." }]
  }, [email]);
  assert.equal(result.emails[0].score, 100);
  assert.equal(result.highlights[0].id, "mail-1");
  assert.throws(() => normalizeAnalysis({
    summary: "Rezumat",
    emails: []
  }, [email]), /did not include every email/);
});

test("reports useful Gemini failure categories without echoing provider details", () => {
  assert.match(geminiErrorMessage(400, "INVALID_ARGUMENT", "API key not valid"), /API key as invalid/);
  assert.match(geminiErrorMessage(403, "PERMISSION_DENIED", "API access denied"), /Generative Language API/);
  assert.match(geminiErrorMessage(404, "NOT_FOUND", "Model not found"), /GEMINI_MODEL/);
  assert.match(geminiErrorMessage(429, "RESOURCE_EXHAUSTED", "Quota exceeded"), /usage limit/);
  const generic = geminiErrorMessage(500, "INTERNAL", "sensitive provider response");
  assert.match(generic, /HTTP 500, INTERNAL/);
  assert.doesNotMatch(generic, /sensitive provider response/);
});
