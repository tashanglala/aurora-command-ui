import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

test("worklet captures across a pause and writes bounded 16 kHz PCM WAV", async () => {
  let Processor;
  globalThis.sampleRate = 16000;
  globalThis.AudioWorkletProcessor = class {
    constructor() {
      this.events = [];
      this.port = { postMessage: (message) => this.events.push(message) };
    }
  };
  globalThis.registerProcessor = (_name, implementation) => { Processor = implementation; };
  await import("./whisperWorklet.js");
  const processor = new Processor({ processorOptions: { epoch: 8 } });

  function play(seconds, amplitude) {
    const block = new Float32Array(128).fill(amplitude);
    for (let location = 0; location < seconds * 16000; location += block.length) {
      assert.equal(processor.process([[block]]), true);
    }
  }

  play(0.5, 0.001);
  assert.deepEqual(processor.events, []);
  play(0.35, 0.05);
  play(0.55, 0.001);
  play(0.35, 0.05);
  play(0.9, 0.001);
  assert.deepEqual(processor.events.map(({ type, epoch }) => [type, epoch]), [
    ["speech", 8], ["utterance", 8],
  ]);

  const wav = processor.events[1].wav;
  const header = new DataView(wav);
  assert.equal(header.getUint32(0), 0x52494646);
  assert.equal(header.getUint32(24, true), 16000);
  assert.equal(header.getUint16(34, true), 16);
  assert.equal(header.getUint32(40, true), wav.byteLength - 44);
  assert.ok(wav.byteLength >= 64044 && wav.byteLength <= 256044);
  const samples = new Int16Array(wav, 44);
  assert.equal(samples[0], 33);
  assert.ok(samples.includes(1638));

  processor.events.length = 0;
  play(8, 0.05);
  assert.equal(processor.events[1].wav.byteLength, 256044);
});

test("recognition serializes requests, drops stale mode results and releases capture", async () => {
  const vite = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    server: { middlewareMode: true, hmr: false },
  });
  const { createWhisperRecognition } = await vite.ssrLoadModule("/src/whisperRecognition.js")
    .finally(() => vite.close());
  const track = new EventTarget();
  track.label = "Test microphone";
  let stops = 0;
  track.stop = () => { stops += 1; };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { mediaDevices: { getUserMedia: async () => stream } },
  });

  globalThis.AudioContext = class {
    constructor({ sampleRate }) {
      assert.equal(sampleRate, 16000);
      this.audioWorklet = {
        addModule: async (url) => {
          assert.match(url, /^blob:/);
          const source = await (await fetch(url)).text();
          assert.match(source, /registerProcessor\("aurora-voice-capture"/);
        },
      };
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    async resume() {}
    async close() {}
  };
  let port;
  globalThis.AudioWorkletNode = class extends EventTarget {
    constructor() {
      super();
      port = this.port = { close() {}, postMessage() {} };
    }
    connect() {}
    disconnect() {}
  };

  const calls = [];
  const bridge = {
    transcribe: (wav, mode) => new Promise((resolve) => { calls.push({ wav, mode, resolve }); }),
  };
  let echo = true;
  const recognition = createWhisperRecognition(bridge, "wake", { isEcho: () => echo });
  const heard = [];
  recognition.onresult = (event) => heard.push(event);
  const ready = new Promise((resolve) => { recognition.onstart = resolve; });
  recognition.start();
  assert.deepEqual(await ready, { deviceLabel: "Test microphone" });
  const send = (type, epoch, wav) => port.onmessage({ data: { type, epoch, wav } });
  const first = new ArrayBuffer(50);
  send("speech", 0);
  echo = false;
  send("utterance", 0, first);
  calls[0].resolve("real words");
  await new Promise(setImmediate);
  assert.equal(heard[0].duringPlayback, true);
  assert.equal(heard[0].results[0][0].transcript, "real words");

  send("utterance", 0, first);
  send("utterance", 0, new ArrayBuffer(52));
  recognition.setMode("commands");
  send("speech", 1);
  const latest = new ArrayBuffer(54);
  send("utterance", 1, new ArrayBuffer(53));
  send("utterance", 1, latest);
  assert.equal(calls.length, 2);
  calls[1].resolve("stale");
  await new Promise(setImmediate);
  assert.equal(heard.length, 1);
  assert.equal(calls[2].mode, "commands");
  assert.equal(calls[2].wav, latest);
  recognition.abort();
  calls[2].resolve("stopped");
  await new Promise(setImmediate);
  assert.equal(stops, 1);
  assert.equal(heard.length, 1);
});
