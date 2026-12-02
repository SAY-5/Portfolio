import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importTypeScript } from './helpers/import-typescript.mjs';

const { SOUNDS, schedule } = await importTypeScript('src/lib/sound.ts');

// Each test that touches the on/off state gets its own copy of the module.
const freshSound = () => importTypeScript('src/lib/sound.ts', { fresh: true });

// AudioParam with the argument checks the Web Audio spec makes.
function fakeParam(value) {
  const events = [];
  const record = (kind, v, time) => {
    if (!Number.isFinite(v) || !Number.isFinite(time)) throw new TypeError(`${kind}(${v}, ${time})`);
    if (time < 0) throw new RangeError(`${kind} at negative time ${time}`);
    if (kind === 'exp' && v === 0) throw new RangeError('exponential ramp to 0');
    events.push({ kind, value: v, time });
  };
  return {
    value,
    events,
    setValueAtTime(v, time) {
      record('set', v, time);
      return this;
    },
    linearRampToValueAtTime(v, time) {
      record('linear', v, time);
      return this;
    },
    exponentialRampToValueAtTime(v, time) {
      record('exp', v, time);
      return this;
    },
  };
}

function fakeNode(kind) {
  return {
    kind,
    connections: [],
    connect(target) {
      this.connections.push(target);
      return target;
    },
  };
}

// Records every node a sound creates on it.
function fakeContext(currentTime = 0) {
  const oscillators = [];
  const gains = [];
  const ctx = {
    currentTime,
    destination: fakeNode('destination'),
    createOscillator() {
      const osc = Object.assign(fakeNode('oscillator'), {
        type: 'sine',
        frequency: fakeParam(440),
        starts: [],
        stops: [],
        start(time = 0) {
          if (this.starts.length) throw new Error('InvalidStateError: started twice');
          if (time < 0) throw new RangeError('start at negative time');
          this.starts.push(time);
        },
        stop(time = 0) {
          if (!this.starts.length) throw new Error('InvalidStateError: stopped before start');
          if (time < 0) throw new RangeError('stop at negative time');
          this.stops.push(time);
        },
      });
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      const gain = Object.assign(fakeNode('gain'), { gain: fakeParam(1) });
      gains.push(gain);
      return gain;
    },
  };
  return { ctx, oscillators, gains };
}

function fakeDocument(hidden) {
  const listeners = new Map();
  return {
    hidden,
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    count: (type) => (listeners.get(type) ?? []).length,
    dispatch(type) {
      for (const listener of listeners.get(type) ?? []) listener();
    },
  };
}

// A browser-like global AudioContext and document for the module state tests.
// As in browsers, `state` changes when the resume or suspend promise settles.
// `resume` says how the nth resume() call goes: 'run' resolves and runs,
// 'reject' rejects, 'stall' stays pending until the test calls ctx.run().
function installWebAudio(t, { hidden = false, resume = () => 'run' } = {}) {
  const contexts = [];
  class FakeAudioContext {
    constructor() {
      const { ctx, oscillators, gains } = fakeContext(5);
      Object.assign(this, ctx, { oscillators, gains, state: 'suspended', resumes: 0, suspends: 0, stalled: [] });
      contexts.push(this);
    }
    resume() {
      this.resumes += 1;
      const how = resume(this.resumes);
      if (how === 'reject') return Promise.reject(new DOMException('Not allowed to start audio', 'NotAllowedError'));
      if (how === 'stall') return new Promise((resolve) => this.stalled.push(resolve));
      return Promise.resolve().then(() => {
        this.state = 'running';
      });
    }
    suspend() {
      this.suspends += 1;
      return Promise.resolve().then(() => {
        this.state = 'suspended';
      });
    }
    run() {
      this.state = 'running';
      for (const resolve of this.stalled.splice(0)) resolve();
    }
  }
  globalThis.AudioContext = FakeAudioContext;
  globalThis.document = fakeDocument(hidden);
  t.after(() => {
    delete globalThis.AudioContext;
    delete globalThis.document;
  });
  return contexts;
}

// Lets pending promise callbacks run.
const settle = () => new Promise((resolve) => setImmediate(resolve));

// Collects promise rejections nobody handled while the test runs.
function watchUnhandled(t) {
  const seen = [];
  const listener = (reason) => seen.push(reason);
  process.on('unhandledRejection', listener);
  t.after(() => process.off('unhandledRejection', listener));
  return seen;
}

function near(actual, expected, message, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `${message}: got ${actual}, expected ${expected}`);
}

test('SOUNDS has the three sounds the interface plays', () => {
  assert.deepEqual(Object.keys(SOUNDS).sort(), ['open', 'step', 'tick']);
});

test('every voice is short, quiet and in the audible range', () => {
  for (const [name, voices] of Object.entries(SOUNDS)) {
    assert.ok(voices.length > 0, `${name} has a voice`);
    voices.forEach((v, i) => {
      const at = `${name}[${i}]`;
      assert.ok(['sine', 'square', 'sawtooth', 'triangle'].includes(v.wave), `${at} wave ${v.wave}`);
      assert.ok(v.seconds > 0 && v.seconds <= 0.25, `${at} lasts ${v.seconds}s`);
      assert.ok(v.peak > 0 && v.peak <= 0.2, `${at} peaks at ${v.peak}`);
      for (const f of [v.from, v.to]) assert.ok(f >= 20 && f <= 20000, `${at} frequency ${f}`);
      const after = v.after ?? 0;
      assert.ok(after >= 0, `${at} starts ${after}s late`);
      assert.ok(after + v.seconds <= 0.25, `${at} ends ${after + v.seconds}s into the sound`);
    });
  }
});

test('schedule shapes each voice into one clean, quiet note', () => {
  for (const name of Object.keys(SOUNDS)) {
    for (const at of [0, 3.25]) {
      const out = fakeNode('out');
      const { ctx, oscillators, gains } = fakeContext(at);
      schedule(ctx, out, name, at);
      const voices = SOUNDS[name];
      assert.equal(oscillators.length, voices.length, `${name} oscillators`);
      assert.equal(gains.length, voices.length, `${name} gains`);

      voices.forEach((voice, i) => {
        const where = `${name}[${i}] at ${at}`;
        const osc = oscillators[i];
        const { events } = gains[i].gain;
        assert.equal(osc.type, voice.wave, `${where} wave`);
        assert.deepEqual(osc.connections, [gains[i]], `${where} oscillator feeds its own gain`);
        assert.deepEqual(gains[i].connections, [out], `${where} gain feeds the output`);

        const start = osc.starts[0];
        assert.ok(start >= at, `${where} starts at ${start}, before ${at}`);
        near(start, at + (voice.after ?? 0), `${where} start`);

        assert.ok(events.length >= 3, `${where} has an envelope`);
        assert.deepEqual([events[0].kind, events[0].value, events[0].time], ['set', 0, start], `${where} gain starts at 0`);
        for (let k = 1; k < events.length; k++) {
          assert.ok(events[k].time >= events[k - 1].time, `${where} envelope runs backwards at ${k}`);
        }
        assert.equal(Math.max(...events.map((e) => e.value)), voice.peak, `${where} peak`);
        const silent = events.at(-1);
        assert.equal(silent.value, 0, `${where} gain ends at 0`);
        assert.ok(
          silent.time >= start + voice.seconds && silent.time <= start + voice.seconds + 0.05,
          `${where} falls silent at ${silent.time - start}s for a ${voice.seconds}s note`,
        );

        const freq = osc.frequency.events;
        assert.deepEqual([freq[0].kind, freq[0].value, freq[0].time], ['set', voice.from, start], `${where} pitch starts`);
        near(freq.at(-1).value, voice.to, `${where} pitch ends`);
        assert.ok(freq.at(-1).time <= silent.time, `${where} pitch glide outlasts the note`);

        // An exponential ramp from 0 or across zero holds its start value instead of ramping.
        for (const param of [events, freq]) {
          param.forEach((e, k) => {
            if (e.kind !== 'exp') return;
            const before = param[k - 1]?.value ?? 0;
            assert.ok(before !== 0 && Math.sign(before) === Math.sign(e.value), `${where} exponential ramp from ${before}`);
          });
        }

        assert.equal(osc.stops.length, 1, `${where} oscillator is stopped`);
        assert.ok(osc.stops[0] >= silent.time, `${where} stops at ${osc.stops[0]} before the gain reaches 0`);
        assert.ok(osc.stops[0] <= start + voice.seconds + 0.1, `${where} oscillator lingers until ${osc.stops[0]}`);
      });
    }
  }
});

test('setSoundOn(true) without Web Audio leaves sound off and does not throw', async () => {
  assert.equal(typeof globalThis.AudioContext, 'undefined', 'plain Node has no AudioContext');
  const sound = await freshSound();
  let told = 0;
  sound.subscribeSound(() => told++);
  assert.doesNotThrow(() => sound.setSoundOn(true));
  assert.equal(sound.isSoundOn(), false);
  assert.equal(told, 0, 'nothing changed, so nobody is told');
  assert.doesNotThrow(() => sound.play('open'));
});

test('sound starts off and play does nothing while it is off', async (t) => {
  const contexts = installWebAudio(t);
  const sound = await freshSound();
  assert.equal(sound.isSoundOn(), false);
  for (const name of ['tick', 'step', 'open']) sound.play(name);
  assert.equal(contexts.length, 0, 'no audio context before sound is turned on');

  sound.setSoundOn(true);
  await settle();
  const [ctx] = contexts;
  const before = ctx.oscillators.length;
  sound.setSoundOn(false);
  // The context is still running until its suspend settles; being off must be enough.
  assert.equal(ctx.state, 'running');
  for (const name of ['tick', 'step', 'open']) sound.play(name);
  assert.equal(ctx.oscillators.length, before, 'nothing scheduled after turning sound off');
  await settle();
  assert.equal(ctx.state, 'suspended');
});

test('turning sound on starts one context and plays the open sound once it is running', async (t) => {
  const contexts = installWebAudio(t);
  const sound = await freshSound();
  let told = 0;
  sound.subscribeSound(() => told++);
  sound.setSoundOn(true);
  assert.equal(sound.isSoundOn(), true);
  assert.equal(told, 1);
  assert.equal(contexts.length, 1);
  const [ctx] = contexts;
  assert.equal(ctx.resumes, 1);
  const master = ctx.gains[0];
  assert.ok(master.connections.includes(ctx.destination), 'master gain reaches the speakers');
  assert.equal(ctx.oscillators.length, 0, 'nothing plays before the context runs');

  await settle();
  assert.equal(ctx.oscillators.length, SOUNDS.open.length, 'the open sound plays once');
  for (const gain of ctx.gains.slice(1)) assert.deepEqual(gain.connections, [master]);
  for (const osc of ctx.oscillators) assert.ok(osc.starts[0] >= ctx.currentTime, 'not scheduled in the past');

  sound.setSoundOn(false);
  assert.equal(ctx.suspends, 1, 'turning off suspends the context');
  await settle();
  sound.setSoundOn(true);
  assert.equal(contexts.length, 1, 'turning on again reuses the context');
  assert.equal(ctx.gains.filter((g) => g.connections.includes(ctx.destination)).length, 1, 'one master gain');
  assert.equal(ctx.resumes, 2);
  await settle();
  assert.equal(ctx.oscillators.length, 2 * SOUNDS.open.length, 'the open sound plays again');
});

test('subscribers are told about changes and not about no-ops', async (t) => {
  installWebAudio(t);
  const sound = await freshSound();
  let told = 0;
  const stop = sound.subscribeSound(() => told++);
  sound.setSoundOn(true);
  assert.equal(told, 1);
  sound.setSoundOn(true);
  assert.equal(told, 1, 'already on');
  sound.setSoundOn(false);
  assert.equal(told, 2);
  sound.setSoundOn(false);
  assert.equal(told, 2, 'already off');
  stop();
  sound.setSoundOn(true);
  assert.equal(told, 2, 'unsubscribed');
});

test('a context that never starts running schedules nothing, so no notes pile up', async (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const contexts = installWebAudio(t, { resume: () => 'stall' });
  const sound = await freshSound();
  sound.setSoundOn(true);
  await settle();
  const [ctx] = contexts;
  for (let i = 0; i < 200; i++) {
    now += 100;
    for (const name of ['tick', 'step', 'open']) sound.play(name);
  }
  await settle();
  assert.equal(ctx.state, 'suspended');
  assert.equal(ctx.oscillators.length, 0, 'nothing is queued on a stalled context');

  // When it finally runs, only the confirming note plays, not the backlog.
  ctx.run();
  await settle();
  assert.equal(ctx.oscillators.length, SOUNDS.open.length);
});

test('a rejected resume plays nothing, throws nothing and leaves sound usable', async (t) => {
  const unhandled = watchUnhandled(t);
  const contexts = installWebAudio(t, { resume: (n) => (n === 1 ? 'reject' : 'run') });
  const sound = await freshSound();
  assert.doesNotThrow(() => sound.setSoundOn(true));
  await settle();
  const [ctx] = contexts;
  sound.play('step');
  assert.equal(ctx.oscillators.length, 0, 'nothing plays on a context that would not start');
  assert.deepEqual(unhandled, []);

  sound.setSoundOn(false);
  sound.setSoundOn(true);
  await settle();
  assert.equal(sound.isSoundOn(), true);
  assert.equal(ctx.oscillators.length, SOUNDS.open.length, 'the next try plays the open sound');
  sound.play('step');
  assert.equal(ctx.oscillators.length, SOUNDS.open.length + SOUNDS.step.length);
});

test('play is silent while the page is hidden', async (t) => {
  const contexts = installWebAudio(t, { hidden: true });
  const sound = await freshSound();
  sound.setSoundOn(true);
  await settle();
  const [ctx] = contexts;
  assert.equal(ctx.state, 'running');
  sound.play('step');
  assert.equal(ctx.oscillators.length, 0, 'nothing plays in a background tab');
  globalThis.document.hidden = false;
  sound.play('step');
  assert.equal(ctx.oscillators.length, SOUNDS.step.length);
});

test('the context sleeps and wakes with the tab, but only while sound is on', async (t) => {
  const unhandled = watchUnhandled(t);
  const contexts = installWebAudio(t, { resume: (n) => (n === 3 ? 'reject' : 'run') });
  const doc = globalThis.document;
  const sound = await freshSound();
  assert.equal(doc.count('visibilitychange'), 1, 'one listener per module');
  const flip = async (hidden) => {
    doc.hidden = hidden;
    doc.dispatch('visibilitychange');
    await settle();
  };

  await flip(true);
  await flip(false);
  assert.equal(contexts.length, 0, 'tab changes alone start no audio');

  sound.setSoundOn(true);
  await settle();
  const [ctx] = contexts;
  await flip(true);
  assert.deepEqual([ctx.suspends, ctx.state], [1, 'suspended'], 'hidden tab suspends');
  await flip(false);
  assert.deepEqual([ctx.resumes, ctx.state], [2, 'running'], 'visible tab resumes');

  // A wake-up that fails is swallowed.
  await flip(true);
  await flip(false);
  assert.equal(ctx.resumes, 3);
  assert.deepEqual(unhandled, []);

  sound.setSoundOn(false);
  await settle();
  const counts = [ctx.suspends, ctx.resumes];
  await flip(true);
  await flip(false);
  assert.deepEqual([ctx.suspends, ctx.resumes], counts, 'tab changes leave a switched-off context alone');
});

test('tick plays at most once per 55 ms; other sounds are not limited', async (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const contexts = installWebAudio(t);
  const sound = await freshSound();
  sound.setSoundOn(true);
  await settle();
  const [ctx] = contexts;
  const count = () => ctx.oscillators.length;
  let expected = count();
  for (const [time, plays] of [[1000, true], [1030, false], [1054.9, false], [1055, true], [1200, true]]) {
    now = time;
    sound.play('tick');
    if (plays) expected += SOUNDS.tick.length;
    assert.equal(count(), expected, `tick at ${time} ms`);
  }
  sound.play('step');
  sound.play('step');
  assert.equal(count(), expected + 2 * SOUNDS.step.length, 'steps are not rate-limited');
});
