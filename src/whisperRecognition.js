import workletSource from "./whisperWorklet.js?raw";

const SAMPLE_RATE = 16000;
const inferenceByBridge = new WeakMap();

function captureError(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") return "not-allowed";
  return "audio-capture";
}

async function transcribeNext(bridge, queue) {
  const request = queue.next;
  if (!request || queue.active) return;
  queue.next = null;
  queue.active = request;
  try {
    if (!request.isCurrent()) return;
    const result = await bridge.transcribe(request.wav, request.mode);
    if (request.isCurrent()) request.report(String(result?.text ?? result ?? "").trim());
  } catch {
    if (request.isCurrent()) request.fail();
  } finally {
    queue.active = null;
    if (queue.next) void transcribeNext(bridge, queue);
  }
}

export function createWhisperRecognition(bridge, mode = "wake", { isEcho = () => false } = {}) {
  const queue = inferenceByBridge.get(bridge) || { active: null, next: null };
  inferenceByBridge.set(bridge, queue);
  let session;

  function release(capture) {
    if (session !== capture) return;
    session = undefined;
    if (queue.next?.capture === capture) queue.next = null;
    const active = queue.active;
    if (active?.capture === capture && bridge.cancelTranscription) {
      Promise.resolve().then(() => {
        if (queue.active === active) return bridge.cancelTranscription();
      }).catch(() => {});
    }
    if (capture.worklet) {
      capture.worklet.port.onmessage = null;
      capture.worklet.port.close();
      capture.worklet.disconnect();
    }
    capture.source?.disconnect();
    for (const track of capture.stream?.getTracks() || []) track.stop();
    if (capture.context?.state !== "closed") capture.context?.close().catch(() => {});
  }

  function fail(capture, error) {
    if (session !== capture) return;
    release(capture);
    recognition.onerror?.({ error });
    recognition.onend?.();
  }

  async function openMicrophone(capture) {
    try {
      capture.context = new AudioContext({ sampleRate: SAMPLE_RATE });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false,
      });
      if (session !== capture) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      capture.stream = stream;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") {
        fail(capture, "audio-capture");
        return;
      }
      track.addEventListener("ended", () => fail(capture, "audio-capture"), { once: true });
      const workletUrl = URL.createObjectURL(new Blob([workletSource], { type: "text/javascript" }));
      try {
        await capture.context.audioWorklet.addModule(workletUrl);
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
      if (session !== capture) return;

      const worklet = new AudioWorkletNode(capture.context, "aurora-voice-capture", {
        channelCount: 1,
        channelCountMode: "explicit",
        outputChannelCount: [1],
        processorOptions: { epoch: capture.epoch },
      });
      capture.worklet = worklet;
      worklet.addEventListener("processorerror", () => fail(capture, "audio-capture"), { once: true });
      worklet.port.onmessage = ({ data }) => {
        if (session !== capture || data.epoch !== capture.epoch) return;
        if (data.type === "speech") {
          capture.duringPlayback = isEcho();
          if (!capture.duringPlayback) recognition.onspeechstart?.();
          return;
        }
        const duringPlayback = capture.duringPlayback || isEcho();
        if (data.type === "unrecognized") {
          recognition.onnomatch?.({ text: "", duringPlayback });
          return;
        }
        if (data.type !== "utterance" || !(data.wav instanceof ArrayBuffer)) return;

        queue.next = {
          capture,
          wav: data.wav,
          mode,
          isCurrent: () => session === capture && data.epoch === capture.epoch,
          report: (text) => {
            if (!text) recognition.onnomatch?.({ text: "", duringPlayback });
            else recognition.onresult?.({
              resultIndex: 0,
              results: [{ 0: { transcript: text }, isFinal: true }],
              duringPlayback,
            });
          },
          fail: () => fail(capture, "local-recognition"),
        };
        void transcribeNext(bridge, queue);
      };

      capture.source = capture.context.createMediaStreamSource(stream);
      capture.source.connect(worklet);
      // The worklet leaves its output silent. Connecting it keeps the audio graph running.
      worklet.connect(capture.context.destination);
      await capture.context.resume();
      if (session === capture) recognition.onstart?.({ deviceLabel: track.label });
    } catch (error) {
      fail(capture, captureError(error));
    }
  }

  const recognition = {
    setMode(nextMode) {
      if (nextMode === mode) return;
      mode = nextMode;
      if (!session) return;
      if (queue.next?.capture === session) queue.next = null;
      session.epoch += 1;
      session.duringPlayback = false;
      session.worklet?.port.postMessage({ epoch: session.epoch });
    },
    start() {
      if (session) return;
      session = { epoch: 0 };
      void openMicrophone(session);
    },
    abort() {
      if (session) release(session);
    },
  };
  return recognition;
}
