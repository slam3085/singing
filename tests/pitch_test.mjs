import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { extractScript, readFileSync } from './helpers.mjs';

const script = extractScript(readFileSync('index.html', 'utf8'));
const chant = JSON.parse(readFileSync('znamenny/line-296.json', 'utf8'));

for (const sampleRate of [44100, 48000]) {
    let now = 0, tick, frequency;
    const points = [];
    const ctx = {
        clearRect() { points.length = 0; },
        fillRect() {}, beginPath() {}, stroke() {}, moveTo() {},
        lineTo(x, y) {
            if (this.strokeStyle === '#1565c0') points.push([x, y]);
        }
    };
    const canvas = { width: 1000, height: 200, getContext: () => ctx };
    const mockInput = {
        fftSize: 2048,
        getFloatTimeDomainData(buf) {
            for (let i = 0; i < buf.length; i++)
                buf[i] = 0.2 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
        }
    };
    const frames = runInNewContext(script.slice(0, script.indexOf('function setMode(')) + `
        chant = data;
        buildRefFrames();
        audioContext = { sampleRate };
        analyser = mockInput;
        collectFrames();
        userFrames;
    `, {
        sampleRate, mockInput, data: chant,
        requestAnimationFrame(fn) { tick = fn; },
        performance: { now: () => now },
        document: {
            querySelectorAll: () => [],
            getElementById: id => id === 'pitchCanvas' ? canvas : id === 'statusBar' ? {} : null
        }
    });
    for (frequency of [0, 220, 220, 0, 110, 110]) {
        now += 33;
        tick();
        const frame = frames.at(-1);
        if (!frequency) {
            assert.equal(frame.midi, null);
            continue;
        }
        assert.ok(Math.abs(frame.midi - (frequency === 220 ? 57 : 45)) < 0.2);
        assert.ok(points.length > 0);
        for (const [x, y] of points)
            assert.ok(x >= 0 && x < canvas.width && y > 0 && y < canvas.height);
    }
    assert.equal(points.length, 4);
}
