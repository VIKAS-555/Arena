import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadPureFunctionsFromIndex() {
  const htmlPath = path.resolve(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'index.html must contain an inline <script> block');

  const script = scriptMatch[1];
  const traceEnd = script.indexOf("var traceCanvas = document.getElementById('trace-canvas');");
  assert.ok(traceEnd > 0, 'Expected pure functions before DOM bindings');
  const pureBlock = script.slice(script.indexOf('var CHALLENGES ='), traceEnd);

  const context: Record<string, unknown> = {
    Math,
    Array,
    Object,
    Map,
    JSON,
    Function,
  };
  vm.createContext(context);
  vm.runInContext(pureBlock, context);
  return context as {
    CHALLENGES: Record<string, {
      filename: string;
      starterCode: string;
      faultCode: string;
      fnName: string;
      cases: Array<{ id: string; args: unknown[]; expected: unknown }>;
    }>;
    deepEqual: (a: unknown, b: unknown) => boolean;
    evaluateChallenge: (code: string, challenge: unknown) => {
      compiled: boolean;
      error: string | null;
      results: Array<{ id: string; passed: boolean; actual: string; error: string | null }>;
    };
    createTraceState: (sampleCount: number) => {
      count: number;
      analog: number[];
      gate: number[];
      energy: number;
      tone: string;
      tick: number;
    };
    triggerTraceSpike: (state: ReturnType<typeof Object>, amplitude: number, tone: string) => {
      energy: number;
      tone: string;
      analog: number[];
      gate: number[];
    };
    stepTraceBuffer: (state: ReturnType<typeof Object>, reducedMotion: boolean) => {
      energy: number;
      tick: number;
      analog: number[];
      gate: number[];
    };
    buildFlapMatrix: (text: string, rows: number, cols: number) => string[][];
  };
}

test('buildFlapMatrix centers multi-line board messages across 6x22 grid', () => {
  const { buildFlapMatrix } = loadPureFunctionsFromIndex();
  const matrix = buildFlapMatrix('STAY HUNGRY \nCODE FASTER \n- SYNAPSE LAB', 6, 22);
  assert.equal(matrix.length, 6);
  assert.equal(matrix[0].length, 22);
  assert.equal(matrix[0].join('').trim(), '');
  assert.equal(matrix[1].join('').trim(), 'STAY HUNGRY');
  assert.equal(matrix[2].join('').trim(), 'CODE FASTER');
  assert.equal(matrix[3].join('').trim(), '- SYNAPSE LAB');
});

test('execution waveform and logic-gate trace state spikes and decays cleanly', () => {
  const { createTraceState, triggerTraceSpike, stepTraceBuffer } = loadPureFunctionsFromIndex();
  const state = createTraceState(64);
  assert.equal(state.analog.length, 64);
  assert.equal(state.gate.length, 64);

  triggerTraceSpike(state, 0.9, 'pass');
  assert.equal(state.tone, 'pass');
  assert.ok(state.energy >= 0.9);
  assert.ok(state.analog.some((v) => Math.abs(v) > 0.5), 'Spike should inject visible waveform pulse');

  for (let i = 0; i < 40; i++) {
    stepTraceBuffer(state, false);
  }
  assert.equal(state.analog.length, 64);
  assert.equal(state.gate.length, 64);
  assert.ok(state.energy >= 0.12 && state.energy < 0.3, 'Energy should decay back toward idle floor');
});

test('all starter challenge solutions pass all 3 cases and fault codes fail at least one case', () => {
  const { CHALLENGES, evaluateChallenge } = loadPureFunctionsFromIndex();
  for (const key of Object.keys(CHALLENGES)) {
    const challenge = CHALLENGES[key];
    const passRun = evaluateChallenge(challenge.starterCode, challenge);
    assert.equal(passRun.compiled, true, `${key} starter should compile`);
    assert.equal(passRun.results.length, 3, `${key} should have 3 cases`);
    assert.ok(
      passRun.results.every((r) => r.passed),
      `${key} starter code must pass all 3 test cases`
    );

    const faultRun = evaluateChallenge(challenge.faultCode, challenge);
    assert.equal(faultRun.compiled, true, `${key} fault code should compile`);
    assert.ok(
      faultRun.results.some((r) => !r.passed),
      `${key} fault code must fail at least one test case`
    );
  }
});

test('evaluateChallenge catches syntax errors and missing functions gracefully', () => {
  const { CHALLENGES, evaluateChallenge } = loadPureFunctionsFromIndex();
  const blitz = CHALLENGES.blitz;

  const syntaxErr = evaluateChallenge('function solve( { broken', blitz);
  assert.equal(syntaxErr.compiled, false);
  assert.ok(syntaxErr.error);
  assert.ok(syntaxErr.results.every((r) => !r.passed));

  const missingFn = evaluateChallenge('const other = () => 42;', blitz);
  assert.equal(missingFn.compiled, false);
  assert.match(missingFn.error ?? '', /Missing function solve/);
  assert.ok(missingFn.results.every((r) => !r.passed));
});
