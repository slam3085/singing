import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { extractScript, readFileSync } from './helpers.mjs';

const script = extractScript(readFileSync('index.html', 'utf8'));

function pick(name) {
    const start = script.indexOf('async function ' + name + '(');
    if (start < 0) throw new Error('function ' + name + ' not found');
    const braceStart = script.indexOf('{', start);
    let depth = 0, i = braceStart;
    for (; i < script.length; i++) {
        if (script[i] === '{') depth++;
        else if (script[i] === '}') { depth--; if (depth === 0) break; }
    }
    return script.slice(start, i + 1);
}

const calls = [];
const mockStream = { getTracks: () => [{}], stop: () => {} };
const sandbox = {
    calls,
    window: {
        AudioContext: class {
            constructor() { this.state = 'running'; }
            createMediaStreamSource() { return { connect: () => {} }; }
            createAnalyser() { return { fftSize: 0 }; }
        }
    },
    navigator: {
        mediaDevices: {
            getUserMedia(constraints) {
                calls.push(constraints);
                return Promise.resolve(mockStream);
            }
        }
    }
};

const code =
    'let audioContext = null, analyser = null, micStream = null;\n' +
    pick('setupMic') +
    '\n(async () => {\n' +
    '    await setupMic();\n' +
    '    const firstStream = micStream;\n' +
    '    const firstAnalyser = analyser;\n' +
    '    await setupMic();\n' +
    '    return { calls, micStream, analyser, firstStream, firstAnalyser };\n' +
    '})();\n';

const result = await runInNewContext(code, sandbox);

// getUserMedia вызывается один раз: повторный вызов setupMic() повторно использует поток
assert.equal(result.calls.length, 1);

// Запрошены нужные ограничения аудио
assert.deepEqual(
    {...result.calls[0].audio},
    { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
);

// micStream — наш mock-поток, и он не пересоздан вторым вызовом
assert.equal(result.micStream, result.firstStream);
assert.equal(result.micStream, mockStream);

// analyser создан при первом вызове и переиспользуется вторым
assert.ok(result.analyser);
assert.equal(result.analyser, result.firstAnalyser);
