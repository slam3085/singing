import { mkdirSync, writeFileSync } from 'node:fs';

export default function setup(): void {
  mkdirSync('test-results', { recursive: true });
  const sampleRate = 48000;
  const samples = sampleRate * 4;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    wav.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * 110 * i) / sampleRate)), 44 + i * 2);
  writeFileSync('test-results/voice.wav', wav);
}
