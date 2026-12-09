const PRE_ROLL_SECONDS = 0.3;
const START_SECONDS = 0.048;
const END_SECONDS = 0.82;
const MIN_VOICE_SECONDS = 0.12;
const MIN_CLIP_SECONDS = 2;
const MAX_CLIP_SECONDS = 8;

function wavBuffer(pcm, samples) {
  const length = Math.max(samples, Math.round(sampleRate * MIN_CLIP_SECONDS));
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, length * 2, true);
  new Int16Array(buffer, 44, samples).set(pcm.subarray(0, samples));
  return buffer;
}

class AuroraVoiceCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.preRoll = new Int16Array(Math.round(PRE_ROLL_SECONDS * sampleRate));
    this.clip = new Int16Array(Math.round(MAX_CLIP_SECONDS * sampleRate));
    this.noiseFloor = 0.0025;
    this.reset(processorOptions.epoch);
    this.port.onmessage = ({ data }) => this.reset(data.epoch);
  }

  reset(epoch) {
    this.epoch = epoch;
    this.position = 0;
    this.preRollCount = 0;
    this.clipCount = 0;
    this.voiceCount = 0;
    this.quietCount = 0;
    this.startCount = 0;
  }

  send(type, wav) {
    this.port.postMessage({ type, epoch: this.epoch, wav }, wav ? [wav] : []);
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input?.length) return true;

    let energy = 0;
    for (const sample of input) energy += sample * sample;
    const rms = Math.sqrt(energy / input.length);
    const threshold = Math.max(0.007, Math.min(0.055, this.noiseFloor * (this.clipCount ? 2 : 3)));
    const voiced = rms >= threshold;

    for (const sample of input) {
      const pcm = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.clipCount) {
        if (this.clipCount < this.clip.length) this.clip[this.clipCount++] = pcm;
      } else {
        this.preRoll[this.position] = pcm;
        this.position = (this.position + 1) % this.preRoll.length;
        this.preRollCount = Math.min(this.preRollCount + 1, this.preRoll.length);
      }
    }

    if (!this.clipCount) {
      if (!voiced) {
        this.noiseFloor += (rms - this.noiseFloor) * 0.025;
        this.startCount = 0;
        return true;
      }
      this.startCount += input.length;
      if (this.startCount < START_SECONDS * sampleRate) return true;

      const beginning = (this.position + this.preRoll.length - this.preRollCount) % this.preRoll.length;
      const first = this.preRoll.subarray(beginning, beginning + this.preRollCount);
      this.clip.set(first);
      this.clip.set(this.preRoll.subarray(0, this.preRollCount - first.length), first.length);
      this.clipCount = this.preRollCount;
      this.voiceCount = this.startCount;
      this.send("speech");
      return true;
    }

    this.quietCount = voiced ? 0 : this.quietCount + input.length;
    if (voiced) this.voiceCount += input.length;
    if (this.quietCount >= END_SECONDS * sampleRate || this.clipCount === this.clip.length) {
      if (this.voiceCount >= MIN_VOICE_SECONDS * sampleRate) {
        this.send("utterance", wavBuffer(this.clip, this.clipCount));
      } else {
        this.send("unrecognized");
      }
      this.reset(this.epoch);
    }
    return true;
  }
}

registerProcessor("aurora-voice-capture", AuroraVoiceCapture);
