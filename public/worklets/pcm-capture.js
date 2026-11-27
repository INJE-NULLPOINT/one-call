// 마이크 입력(Float32)을 16비트 PCM으로 바꿔 약 100ms마다 메인 스레드로 보낸다.
// 표본율은 AudioContext 기본값 그대로 보내고, mimeType에 rate를 적어 Gemini가 다시 맞추게 한다.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    // 크기는 따로 기억한다. 버퍼를 넘기면(transfer) chunk.length가 0이 되기 때문.
    this.size = Math.round(sampleRate / 10);
    this.chunk = new Int16Array(this.size);
    this.pos = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.chunk[this.pos++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.pos === this.size) {
        let sum = 0;
        for (let j = 0; j < this.size; j++) sum += Math.abs(this.chunk[j]);
        this.port.postMessage({ pcm: this.chunk.buffer, level: sum / this.size / 0x8000 }, [this.chunk.buffer]);
        this.chunk = new Int16Array(this.size);
        this.pos = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture', PcmCapture);
