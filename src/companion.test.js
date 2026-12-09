import assert from "node:assert/strict";
import test from "node:test";
import { completeCompanionReply, selectCompanionModel, routeCompanion, START_MESSAGE } from "./companion.js";
import { askOllama } from "./learning.js";
import { normalize, shouldAcceptVoiceResult } from "./voice.js";

test("waits for a complete useful response", () => {
  assert.equal(completeCompanionReply("It sounds like you worked hard"), "");
  assert.equal(completeCompanionReply("It sounds hard to tell Dr."), "");
  assert.equal(completeCompanionReply("It sounds hard to tell Dr. Rivera how much that mattered."), "It sounds hard to tell Dr. Rivera how much that mattered.");
  assert.equal(completeCompanionReply("You put in effort and wanted to see it pay off. Here is more."), "You put in effort and wanted to see it pay off.");
});

test("uses a smaller installed companion model only in Automatic mode", () => {
  const models = ["llama3.2:latest", "llama3.2:1b"];
  assert.equal(selectCompanionModel(models), "llama3.2:1b");
  assert.equal(selectCompanionModel(models, "llama3.2:latest"), "llama3.2:latest");
  assert.equal(selectCompanionModel(models, "unavailable"), "");
});

test("recognizes a spoken exit even when Companion is answering", () => {
  const options = { isFinal: true, echoWindow: true, companionActive: true };
  for (const spoken of ["That’s enough.", "That's enough, Aurora.", "That is enough.", "Okay, that s enough now."]) {
    const result = normalize(spoken);
    assert.equal(routeCompanion(result, true), "end", spoken);
    assert.equal(shouldAcceptVoiceResult(result, options), true, spoken);
  }

  assert.equal(shouldAcceptVoiceResult("thats enough", { ...options, isFinal: false }), false);
  assert.equal(shouldAcceptVoiceResult("thats enough", { ...options, companionActive: false }), false);
  assert.equal(shouldAcceptVoiceResult("thats enough", { ...options, spokenText: "That’s enough." }), false);
  assert.equal(shouldAcceptVoiceResult("stop talking", options), true);
  assert.equal(shouldAcceptVoiceResult("i told them thats enough but it got worse", options), false);
  assert.equal(routeCompanion("i told them thats enough but it got worse", true), "chat");
  assert.doesNotMatch(normalize(START_MESSAGE), /thats enough/);
});

test("returns the first companion sentence before the stream finishes", { timeout: 2000 }, async (t) => {
  let cancelled = false;
  let input;
  let verifyLocal = false;
  const encode = new TextEncoder();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/api/show")) {
      verifyLocal = true;
      return Response.json({});
    }
    assert(verifyLocal);
    assert.equal(url, "http://127.0.0.1:11434/api/chat");
    input = JSON.parse(init.body);
    const stream = new ReadableStream({
      start(controller) {
        for (const content of ["It sounds like you worked hard", " and hoped to see it pay off."]) {
          controller.enqueue(encode.encode(JSON.stringify({ message: { content } }) + "\n"));
        }
      },
      cancel() { cancelled = true; },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson" } });
  });
  const answer = await askOllama({
    model: "llama3.2:latest", system: "Reply briefly.", messages: [{ role: "user", content: "Practice was tough." }],
    requireLocal: true, options: { num_predict: 56 }, keepAlive: "10m", think: false,
    completeReply: completeCompanionReply,
  });
  assert.equal(answer, "It sounds like you worked hard and hoped to see it pay off.");
  assert(cancelled);
  assert.equal(input.stream, true);
  assert.equal(input.options.num_predict, 56);
  assert.equal(input.keep_alive, "10m");
  assert.equal(input.think, false);
});
