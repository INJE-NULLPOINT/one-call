// 전화 벨소리(한국 일반 전화 신호음 비슷하게: 1초 울리고 2초 쉼). 파일 없이 WebAudio로 만든다.
export function startRingtone(ctx: AudioContext): () => void {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  const oscs = [440, 480].map((f) => {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.connect(gain);
    o.start();
    return o;
  });
  let stopped = false;
  const cycle = () => {
    if (stopped) return;
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.setValueAtTime(0, t + 1);
  };
  cycle();
  const timer = setInterval(cycle, 3000);
  return () => {
    stopped = true;
    clearInterval(timer);
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    oscs.forEach((o) => o.stop());
    gain.disconnect();
  };
}
