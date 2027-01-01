// يجمع صوت الميكروفون ويرسله على دفعات (عُشر ثانية)
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(Math.round(sampleRate / 10)); this.n = 0; }
  process(inputs) {
    const input = inputs[0][0];
    if (input) for (const v of input) {
      this.buffer[this.n++] = v;
      if (this.n === this.buffer.length) { this.port.postMessage(this.buffer.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
