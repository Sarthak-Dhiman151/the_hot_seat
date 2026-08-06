export let audioCtx: AudioContext | null = null;
export let isMuted = false;

export const setMuted = (muted: boolean) => {
  isMuted = muted;
  if (audioCtx) {
    if (muted) {
      audioCtx.suspend();
    } else {
      audioCtx.resume();
    }
  }
};

export const initAudio = () => {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended' && !isMuted) {
    audioCtx.resume();
  }
};

const playTone = (freq: number, type: OscillatorType, duration: number, vol = 0.05) => {
  if (!audioCtx || isMuted) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
};

export const playClick = () => {
  initAudio();
  playTone(800, 'square', 0.05, 0.03);
};

export const playAlert = () => {
  initAudio();
  playTone(600, 'square', 0.1, 0.05);
  setTimeout(() => playTone(800, 'square', 0.15, 0.05), 100);
};

export const playError = () => {
  initAudio();
  playTone(150, 'sawtooth', 0.3, 0.05);
};

export const playSuccess = () => {
  initAudio();
  playTone(400, 'square', 0.1, 0.03);
  setTimeout(() => playTone(600, 'square', 0.15, 0.03), 100);
  setTimeout(() => playTone(800, 'square', 0.2, 0.03), 200);
};

export const playBlip = () => {
  initAudio();
  playTone(1200, 'square', 0.05, 0.02);
};

let ambientPlaying = false;

export const startAmbientNoise = () => {
  if (ambientPlaying) return;
  initAudio();
  if (!audioCtx) return;
  ambientPlaying = true;

  // Create a low drone hum
  const humOsc = audioCtx.createOscillator();
  humOsc.type = 'sawtooth';
  humOsc.frequency.value = 55;

  const humFilter = audioCtx.createBiquadFilter();
  humFilter.type = 'lowpass';
  humFilter.frequency.value = 200;

  const humGain = audioCtx.createGain();
  humGain.gain.value = 0.03;

  humOsc.connect(humFilter);
  humFilter.connect(humGain);
  humGain.connect(audioCtx.destination);
  humOsc.start();

  // Create subtle brown noise
  const bufferSize = audioCtx.sampleRate * 2;
  const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    output[i] = (lastOut + (0.02 * white)) / 1.02;
    lastOut = output[i];
    output[i] *= 3.5;
  }

  const noiseSrc = audioCtx.createBufferSource();
  noiseSrc.buffer = noiseBuffer;
  noiseSrc.loop = true;
  
  const noiseFilter = audioCtx.createBiquadFilter();
  noiseFilter.type = 'lowpass';
  noiseFilter.frequency.value = 1000;
  
  const noiseGain = audioCtx.createGain();
  noiseGain.gain.value = 0.015;

  noiseSrc.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(audioCtx.destination);
  noiseSrc.start();
};
