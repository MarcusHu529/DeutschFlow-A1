import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function loadDeutschFlow() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'index.html must contain an inline <script> block');

  const memoryStore = new Map();
  const mockLocalStorage = {
    getItem: (k) => (memoryStore.has(k) ? memoryStore.get(k) : null),
    setItem: (k, v) => { memoryStore.set(k, String(v)); },
    removeItem: (k) => { memoryStore.delete(k); }
  };

  const audioCalls = [];
  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    resume() { return Promise.resolve(); }
    createOscillator() {
      const rec = { type: '', freqs: [], started: false, stopped: false };
      audioCalls.push(rec);
      return {
        get type() { return rec.type; },
        set type(v) { rec.type = v; },
        frequency: {
          setValueAtTime: (freq, time) => { rec.freqs.push({ freq, time }); }
        },
        connect: () => {},
        start: () => { rec.started = true; },
        stop: () => { rec.stopped = true; }
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {}
        },
        connect: () => {}
      };
    }
  }

  const sandbox = {
    window: {
      localStorage: mockLocalStorage,
      AudioContext: MockAudioContext
    },
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    RegExp,
    Promise,
    Blob,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval
  };
  vm.createContext(sandbox);
  vm.runInContext(match[1], sandbox, { filename: 'index.html' });
  assert.ok(sandbox.window.DeutschFlow, 'window.DeutschFlow API must be exposed');
  return { DF: sandbox.window.DeutschFlow, audioCalls };
}

const { DF, audioCalls } = loadDeutschFlow();

test('BUILTIN_CHAPTERS pass strict Schema 1.0 validation with expected counts', () => {
  const res = DF.Validator.validateChaptersPayload({
    schemaVersion: '1.0',
    chapters: DF.BUILTIN_CHAPTERS
  });
  assert.equal(res.ok, true, 'Expected 0 errors, got: ' + res.errors.join('; '));
  assert.equal(res.chapters.length, 3);

  const vocabCount = res.chapters.reduce((s, c) => s + c.vocab.length, 0);
  const clozeCount = res.chapters.reduce((s, c) => s + c.cloze.length, 0);
  const grammarCount = res.chapters.reduce((s, c) => s + c.grammar.length, 0);
  assert.equal(vocabCount, 36);
  assert.equal(clozeCount, 15);
  assert.equal(grammarCount, 18);

  // Check exact spec example presence
  assert.equal(res.chapters[0].vocab[0].id, 'ch01_v01');
  assert.equal(res.chapters[0].vocab[0].article, 'der');
  assert.equal(res.chapters[0].vocab[0].word, 'Name');
  assert.equal(res.chapters[0].cloze[0].id, 'ch01_c01');
  assert.equal(res.chapters[0].grammar[0].id, 'ch01_g01');
});

test('sample-chapters/kapitel_01_03_starter.json passes Schema 1.0 validation', () => {
  const sampleRaw = fs.readFileSync(
    path.join(ROOT, 'sample-chapters', 'kapitel_01_03_starter.json'),
    'utf8'
  );
  const res = DF.Validator.validateChaptersPayload(sampleRaw);
  assert.equal(res.ok, true, res.errors.join('; '));
  assert.equal(res.chapters.length, 3);
});

test('SRS 3-mastery progression requires 3 independent passes and handles consolidation', () => {
  const t0 = 1_700_000_000_000;
  const { HOUR_MS, DAY_MS } = DF.SRS;

  // 0 -> 1 (+12h, still learning)
  let r = DF.SRS.rateWord(DF.SRS.getDefaultRecord(), 'mastered', t0);
  assert.equal(r.nextRecord.masteryCount, 1);
  assert.equal(r.nextRecord.status, 'learning');
  assert.equal(r.nextRecord.nextReviewAt, t0 + 12 * HOUR_MS);
  assert.equal(r.reinsertOffset, null);

  // 1 -> 2 (+2d, still learning)
  const t1 = r.nextRecord.nextReviewAt;
  r = DF.SRS.rateWord(r.nextRecord, 'mastered', t1);
  assert.equal(r.nextRecord.masteryCount, 2);
  assert.equal(r.nextRecord.status, 'learning');
  assert.equal(r.nextRecord.nextReviewAt, t1 + 2 * DAY_MS);

  // 2 -> 3 (+7d, mastered!)
  const t2 = r.nextRecord.nextReviewAt;
  r = DF.SRS.rateWord(r.nextRecord, 'mastered', t2);
  assert.equal(r.nextRecord.masteryCount, 3);
  assert.equal(r.nextRecord.status, 'mastered');
  assert.equal(r.nextRecord.nextReviewAt, t2 + 7 * DAY_MS);

  // Consolidation 1 (+14d)
  const t3 = r.nextRecord.nextReviewAt;
  r = DF.SRS.rateWord(r.nextRecord, 'mastered', t3);
  assert.equal(r.nextRecord.masteryCount, 3);
  assert.equal(r.nextRecord.status, 'mastered');
  assert.equal(r.nextRecord.nextReviewAt, t3 + 14 * DAY_MS);

  // Consolidation 2 (+30d)
  const t4 = r.nextRecord.nextReviewAt;
  r = DF.SRS.rateWord(r.nextRecord, 'mastered', t4);
  assert.equal(r.nextRecord.masteryCount, 3);
  assert.equal(r.nextRecord.nextReviewAt, t4 + 30 * DAY_MS);
});

test('SRS Fuzzy demotes 2->1, keeps 0->0 and 1->1, schedules +4h and reinserts +4', () => {
  const now = 1_700_000_000_000;
  const f0 = DF.SRS.rateWord({ masteryCount: 0, reviewCount: 0, lapseCount: 0, status: 'new' }, 'fuzzy', now);
  assert.equal(f0.nextRecord.masteryCount, 0);
  assert.equal(f0.nextRecord.nextReviewAt, now + 4 * DF.SRS.HOUR_MS);
  assert.equal(f0.reinsertOffset, 4);

  const f1 = DF.SRS.rateWord({ masteryCount: 1, reviewCount: 1, lapseCount: 0, status: 'learning' }, 'fuzzy', now);
  assert.equal(f1.nextRecord.masteryCount, 1);
  assert.equal(f1.reinsertOffset, 4);

  const f2 = DF.SRS.rateWord({ masteryCount: 2, reviewCount: 2, lapseCount: 0, status: 'learning' }, 'fuzzy', now);
  assert.equal(f2.nextRecord.masteryCount, 1);
  assert.equal(f2.nextRecord.status, 'learning');
  assert.equal(f2.nextRecord.nextReviewAt, now + 4 * DF.SRS.HOUR_MS);
  assert.equal(f2.reinsertOffset, 4);
});

test('SRS Forgot resets to 0, increments lapseCount, reinserts +2, and blocks same-session gaming', () => {
  const now = 1_700_000_000_000;
  const masteredRec = {
    masteryCount: 3,
    reviewCount: 4,
    lapseCount: 0,
    status: 'mastered',
    lastReviewedAt: now - 1000,
    nextReviewAt: now - 10,
    consolidationLevel: 1
  };
  const forgotRes = DF.SRS.rateWord(masteredRec, 'forgot', now);
  assert.equal(forgotRes.nextRecord.masteryCount, 0);
  assert.equal(forgotRes.nextRecord.lapseCount, 1);
  assert.equal(forgotRes.nextRecord.reviewCount, 5);
  assert.equal(forgotRes.nextRecord.status, 'learning');
  assert.equal(forgotRes.reinsertOffset, 2);
  assert.equal(forgotRes.reinsertReason, 'forgot');

  // Passing the same-session short-term re-check MUST NOT advance masteryCount
  const recheckRes = DF.SRS.rateWord(forgotRes.nextRecord, 'mastered', now + 60_000, {
    reinsertReason: forgotRes.reinsertReason
  });
  assert.equal(recheckRes.nextRecord.masteryCount, 0);
  assert.equal(recheckRes.nextRecord.status, 'learning');
  assert.equal(recheckRes.nextRecord.nextReviewAt, now + 60_000 + 12 * DF.SRS.HOUR_MS);
  assert.equal(recheckRes.reinsertOffset, null);

  // Same protection applies after Fuzzy re-check
  const fuzzyCheck = DF.SRS.rateWord(
    { masteryCount: 1, reviewCount: 2, lapseCount: 0, status: 'learning' },
    'mastered',
    now + 60_000,
    { reinsertReason: 'fuzzy' }
  );
  assert.equal(fuzzyCheck.nextRecord.masteryCount, 1);
  assert.equal(fuzzyCheck.nextRecord.nextReviewAt, now + 60_000 + 4 * DF.SRS.HOUR_MS);
});

test('SessionEngine prioritizes Due -> Learning/New -> Cloze (wrong first) -> Grammar (wrong first)', () => {
  const now = 1_700_000_000_000;
  const ch = DF.BUILTIN_CHAPTERS[0];
  const state = {
    srs: {
      // ch01_v03 is due now and unmastered -> MUST be first
      ch01_v03: { masteryCount: 1, reviewCount: 1, lapseCount: 0, status: 'learning', nextReviewAt: now - 5000 },
      // ch01_v01 is already mastered and NOT due -> should not lead queue
      ch01_v01: { masteryCount: 3, reviewCount: 3, lapseCount: 0, status: 'mastered', nextReviewAt: now + 5 * DF.SRS.DAY_MS }
    },
    exerciseProgress: {
      cloze: {
        ch01_c04: { solved: false, attempts: 1, lastCorrect: false }
      },
      grammar: {
        ch01_g05: { solved: false, attempts: 1, lastCorrect: false }
      }
    }
  };
  const queue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    chapterId: ch.id,
    mode: 'mixed',
    state,
    now
  });
  assert.equal(queue[0].kind, 'vocab');
  assert.equal(queue[0].itemId, 'ch01_v03');

  const firstCloze = queue.find((q) => q.kind === 'cloze');
  assert.equal(firstCloze.itemId, 'ch01_c04');

  const firstGrammar = queue.find((q) => q.kind === 'grammar');
  assert.equal(firstGrammar.itemId, 'ch01_g05');
});

test('SessionEngine insertRequeueItem handles offsets 2 & 4, end clamping, and deduplication', () => {
  const q = [
    { kind: 'vocab', itemId: 'v1' },
    { kind: 'vocab', itemId: 'v2' },
    { kind: 'vocab', itemId: 'v3' },
    { kind: 'vocab', itemId: 'v4' },
    { kind: 'vocab', itemId: 'v5' },
    { kind: 'vocab', itemId: 'v1' } // pending duplicate to deduplicate
  ];

  // offset 2 from index 0 -> after v2 & v3 (at index 3)
  const q2 = DF.SessionEngine.insertRequeueItem(q, 0, { kind: 'vocab', itemId: 'v1', reinsertReason: 'forgot' }, 2);
  assert.deepEqual(q2.map((x) => x.itemId), ['v1', 'v2', 'v3', 'v1', 'v4', 'v5']);
  assert.equal(q2[3].reinsertReason, 'forgot');

  // offset 4 from index 0 -> after 4 items (at index 5)
  const q4 = DF.SessionEngine.insertRequeueItem(q, 0, { kind: 'vocab', itemId: 'v1', reinsertReason: 'fuzzy' }, 4);
  assert.deepEqual(q4.map((x) => x.itemId), ['v1', 'v2', 'v3', 'v4', 'v5', 'v1']);

  // Clamping when remaining queue is shorter than offset
  const shortQ = [{ kind: 'vocab', itemId: 'a' }, { kind: 'vocab', itemId: 'b' }];
  const shortRes = DF.SessionEngine.insertRequeueItem(shortQ, 0, { kind: 'vocab', itemId: 'a', reinsertReason: 'forgot' }, 2);
  assert.deepEqual(shortRes.map((x) => x.itemId), ['a', 'b', 'a']);
});

test('SessionEngine sanitizeActiveSession drops removed items cleanly', () => {
  const sess = {
    chapterId: 'ch99',
    mode: 'mixed',
    queue: [
      { kind: 'vocab', itemId: 'deleted_1' },
      { kind: 'vocab', itemId: 'ch01_v01' },
      { kind: 'cloze', itemId: 'ch01_c01' }
    ],
    currentIndex: 1,
    remainingSeconds: 300
  };
  const clean = DF.SessionEngine.sanitizeActiveSession(sess, DF.BUILTIN_CHAPTERS);
  assert.equal(clean.queue.length, 2);
  assert.equal(clean.currentIndex, 0);
  assert.equal(clean.queue[0].itemId, 'ch01_v01');

  const empty = DF.SessionEngine.sanitizeActiveSession(
    { queue: [{ kind: 'vocab', itemId: 'gone' }], currentIndex: 0 },
    DF.BUILTIN_CHAPTERS
  );
  assert.equal(empty, null);
});

test('Cloze grading supports exact, whitespace trimming, capitalization tip, and wrong', () => {
  const cloze1 = DF.BUILTIN_CHAPTERS[0].cloze[0]; // komme, wohne
  assert.equal(DF.SessionEngine.gradeCloze(cloze1, ['komme', 'wohne']).status, 'exact');
  assert.equal(DF.SessionEngine.gradeCloze(cloze1, ['  komme  ', ' wohne ']).status, 'exact');
  assert.equal(DF.SessionEngine.gradeCloze(cloze1, ['kommst', 'wohne']).status, 'wrong');

  const clozeNoun = DF.BUILTIN_CHAPTERS[0].cloze[1]; // Name
  const capRes = DF.SessionEngine.gradeCloze(clozeNoun, ['name']);
  assert.equal(capRes.status, 'capitalization');
  assert.equal(capRes.passed, true);
  assert.deepEqual(Array.from(capRes.perBlank), ['capitalization']);
});

test('Grammar grading supports mcq, conjugation, and reorder', () => {
  const mcq = DF.BUILTIN_CHAPTERS[0].grammar[0];
  assert.equal(DF.SessionEngine.gradeGrammar(mcq, 1).passed, true);
  assert.equal(DF.SessionEngine.gradeGrammar(mcq, 0).passed, false);

  const conj = DF.BUILTIN_CHAPTERS[0].grammar[2]; // wir sind
  assert.equal(DF.SessionEngine.gradeGrammar(conj, 'sind').status, 'exact');
  assert.equal(DF.SessionEngine.gradeGrammar(conj, 'Sind').status, 'capitalization');
  assert.equal(DF.SessionEngine.gradeGrammar(conj, 'bist').status, 'wrong');
  assert.equal(DF.SessionEngine.gradeGrammar(conj, 3).passed, true);

  const reorder = DF.BUILTIN_CHAPTERS[0].grammar[4]; // Heute lerne ich Deutsch.
  assert.equal(DF.SessionEngine.gradeGrammar(reorder, ['Heute', 'lerne', 'ich', 'Deutsch.']).status, 'exact');
  assert.equal(DF.SessionEngine.gradeGrammar(reorder, ['ich', 'Heute', 'lerne', 'Deutsch.']).status, 'wrong');
});

test('Validator rejects malformed JSON, mismatched sentenceParts/answers, bad bounds, and duplicate IDs', () => {
  assert.equal(DF.Validator.validateChaptersPayload('{bad json').ok, false);
  assert.equal(DF.Validator.validateChaptersPayload({ chapters: [] }).ok, false);

  const mismatchedCloze = {
    schemaVersion: '1.0',
    chapters: [{
      id: 'ch09',
      number: 9,
      titleDe: 'Test',
      titleEn: 'Test',
      vocab: [],
      cloze: [{
        id: 'ch09_c01',
        sentenceParts: ['A ', ' B'],
        answers: ['x', 'y'],
        wordBank: ['x', 'y']
      }],
      grammar: []
    }]
  };
  const rMismatch = DF.Validator.validateChaptersPayload(mismatchedCloze);
  assert.equal(rMismatch.ok, false);
  assert.ok(rMismatch.errors.some((e) => e.includes('sentenceParts length')));

  const badMcq = {
    chapters: [{
      id: 'ch09',
      number: 9,
      titleDe: 'Test',
      titleEn: 'Test',
      grammar: [{
        id: 'ch09_g01',
        type: 'mcq',
        options: ['a', 'b'],
        correctIndex: 5
      }]
    }]
  };
  assert.equal(DF.Validator.validateChaptersPayload(badMcq).ok, false);

  const dupIds = {
    chapters: [{
      id: 'ch09',
      number: 9,
      titleDe: 'Dup',
      titleEn: 'Dup',
      vocab: [
        { id: 'dup_1', article: 'der', word: 'Tisch', meaningEn: 'table' },
        { id: 'dup_1', article: 'die', word: 'Lampe', meaningEn: 'lamp' }
      ]
    }]
  };
  assert.equal(DF.Validator.validateChaptersPayload(dupIds).ok, false);
});

test('mergeChapters preserves existing SRS progress when updating a chapter', () => {
  const customCh1 = {
    id: 'ch01',
    number: 1,
    titleDe: 'Hallo! Aktualisiert',
    titleEn: 'Hello! Updated',
    level: 'A1',
    vocab: [DF.BUILTIN_CHAPTERS[0].vocab[0]],
    cloze: [],
    grammar: []
  };
  const merged = DF.mergeChapters(DF.BUILTIN_CHAPTERS, [customCh1]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].titleDe, 'Hallo! Aktualisiert');

  const state = {
    srs: {
      ch01_v01: { masteryCount: 3, reviewCount: 3, lapseCount: 0, status: 'mastered', nextReviewAt: Date.now() + 99999 }
    },
    exerciseProgress: { cloze: {}, grammar: {} }
  };
  const st = DF.computeChapterStats(merged[0], state, Date.now());
  assert.equal(st.vocabMastered, 1);
  assert.equal(st.vocabTotal, 1);
  assert.equal(st.vocabPct, 100);
});

test('Backup export & restore validation follow Schema 3.2', () => {
  const sampleState = {
    settings: { defaultSessionMinutes: 15, ttsRate: 0.7, preferredVoiceURI: 'de-anna', clozeInputMode: 'typing' },
    srs: { ch01_v01: { masteryCount: 2, reviewCount: 4, lapseCount: 1, status: 'learning', nextReviewAt: 12345 } },
    exerciseProgress: { cloze: { ch01_c01: { solved: true, attempts: 1, lastCorrect: true } }, grammar: {} },
    activeSession: { chapterId: 'ch01', mode: 'mixed', queue: [{ kind: 'vocab', itemId: 'ch01_v01' }], currentIndex: 0, remainingSeconds: 400 },
    customChapters: []
  };
  const exported = DF.buildBackupObject(sampleState);
  assert.equal(exported.backupVersion, '1.0');
  assert.ok(exported.exportedAt);

  const val = DF.Validator.validateBackupPayload(JSON.stringify(exported));
  assert.equal(val.ok, true);
  assert.equal(val.summary.srsWords, 1);
  assert.equal(val.summary.exerciseRecords, 1);
  assert.equal(val.summary.hasActiveSession, true);

  assert.equal(DF.Validator.validateBackupPayload('{"hello":"world"}').ok, false);
});

test('escapeHtml neutralizes HTML/JS injection characters', () => {
  const escaped = DF.escapeHtml('<script>alert("x")</script>\'&');
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&#39;&amp;');
});

test('TTS prefers de-DE quality voices and strips (Pl.) when reading plural nouns', () => {
  const voices = [
    { name: 'Zarvox', lang: 'de-DE', localService: true, voiceURI: 'zarvox' },
    { name: 'Anna', lang: 'de-DE', localService: true, voiceURI: 'anna' },
    { name: 'Austrian Voice', lang: 'de-AT', localService: true, voiceURI: 'at' },
    { name: 'English US', lang: 'en-US', localService: true, voiceURI: 'en' }
  ];
  const best = DF.TTS.selectBestGermanVoice(voices, '');
  assert.equal(best.voiceURI, 'anna');

  const forced = DF.TTS.selectBestGermanVoice(voices, 'at');
  assert.equal(forced.voiceURI, 'at');

  assert.equal(DF.TTS.formatVocabSpeech({ article: 'die (Pl.)', word: 'Leute' }), 'die Leute');
  assert.equal(DF.TTS.formatVocabSpeech({ article: 'der', word: 'Name' }), 'der Name');
  assert.equal(DF.TTS.formatVocabSpeech({ article: '', word: 'kommen' }), 'kommen');
});

test('SRS predictRatingLabels uses unified X/3 · interval format across all states', () => {
  const unifiedPattern = /^[0-3]\/3 · (Now|\+\d+[hd])$/;
  const cases = [
    { rec: { masteryCount: 0, reviewCount: 0, lapseCount: 0, status: 'new' }, reason: null, expected: { forgot: '0/3 · Now', fuzzy: '0/3 · +4h', mastered: '1/3 · +12h' } },
    { rec: { masteryCount: 1, reviewCount: 1, lapseCount: 0, status: 'learning' }, reason: null, expected: { forgot: '0/3 · Now', fuzzy: '1/3 · +4h', mastered: '2/3 · +2d' } },
    { rec: { masteryCount: 2, reviewCount: 2, lapseCount: 0, status: 'learning' }, reason: null, expected: { forgot: '0/3 · Now', fuzzy: '1/3 · +4h', mastered: '3/3 · +7d' } },
    { rec: { masteryCount: 3, reviewCount: 3, lapseCount: 0, status: 'mastered', consolidationLevel: 0 }, reason: null, expected: { forgot: '0/3 · Now', fuzzy: '1/3 · +4h', mastered: '3/3 · +14d' } },
    { rec: { masteryCount: 3, reviewCount: 4, lapseCount: 0, status: 'mastered', consolidationLevel: 1 }, reason: null, expected: { forgot: '0/3 · Now', fuzzy: '1/3 · +4h', mastered: '3/3 · +30d' } },
    { rec: { masteryCount: 0, reviewCount: 2, lapseCount: 1, status: 'learning' }, reason: 'forgot', expected: { forgot: '0/3 · Now', fuzzy: '0/3 · +4h', mastered: '0/3 · +12h' } },
    { rec: { masteryCount: 1, reviewCount: 3, lapseCount: 0, status: 'learning' }, reason: 'fuzzy', expected: { forgot: '0/3 · Now', fuzzy: '1/3 · +4h', mastered: '1/3 · +4h' } }
  ];

  for (const c of cases) {
    const labels = DF.SRS.predictRatingLabels(c.rec, c.reason);
    assert.deepEqual({ ...labels }, c.expected);
    for (const val of Object.values(labels)) {
      assert.match(val, unifiedPattern);
      assert.doesNotMatch(val, /cards|→|Check/);
    }
  }
});

test('DEFAULT_SETTINGS includes theme and soundEffects and backup preserves them', () => {
  assert.equal(DF.DEFAULT_SETTINGS.theme, 'light');
  assert.equal(DF.DEFAULT_SETTINGS.soundEffects, true);

  const exported = DF.buildBackupObject({
    settings: { ...DF.DEFAULT_SETTINGS, theme: 'dark', soundEffects: false },
    srs: {},
    exerciseProgress: { cloze: {}, grammar: {} },
    activeSession: null,
    customChapters: []
  });
  const res = DF.Validator.validateBackupPayload(JSON.stringify(exported));
  assert.equal(res.ok, true);
  assert.equal(res.backup.settings.theme, 'dark');
  assert.equal(res.backup.settings.soundEffects, false);
});

test('SoundFX plays distinct ascending sine chime for correct and descending triangle tone for wrong', () => {
  audioCalls.length = 0;

  assert.equal(DF.SoundFX.playQuizFeedback('exact', true), 'correct');
  assert.equal(audioCalls.length, 3);
  assert.deepEqual(audioCalls.map((o) => o.type), ['sine', 'sine', 'sine']);
  assert.deepEqual(audioCalls.map((o) => o.freqs[0].freq), [523.25, 659.25, 783.99]);
  assert.ok(audioCalls.every((o) => o.started && o.stopped));

  audioCalls.length = 0;
  assert.equal(DF.SoundFX.playQuizFeedback('capitalization', true), 'correct');
  assert.equal(audioCalls.length, 3);
  assert.deepEqual(audioCalls.map((o) => o.type), ['sine', 'sine', 'sine']);

  audioCalls.length = 0;
  assert.equal(DF.SoundFX.playQuizFeedback('wrong', true), 'wrong');
  assert.equal(audioCalls.length, 2);
  assert.deepEqual(audioCalls.map((o) => o.type), ['triangle', 'triangle']);
  assert.deepEqual(audioCalls.map((o) => o.freqs[0].freq), [246.94, 196.00]);
  assert.ok(audioCalls.every((o) => o.started && o.stopped));

  audioCalls.length = 0;
  assert.equal(DF.SoundFX.playQuizFeedback('exact', false), 'muted');
  assert.equal(audioCalls.length, 0);
});

test('SessionEngine.getArticleDrillNouns strictly filters der/die/das and includes imported chapters', () => {
  const customCh4 = {
    id: 'ch04',
    number: 4,
    titleDe: 'Wohnung',
    titleEn: 'Apartment',
    vocab: [
      { id: 'ch04_v01', article: 'der', word: 'Tisch', plural: 'die Tische', meaningEn: 'table' },
      { id: 'ch04_v02', article: 'die (Pl.)', word: 'Möbel', plural: 'nur Plural', meaningEn: 'furniture' },
      { id: 'ch04_v03', article: '', word: 'wohnen', meaningEn: 'to live' },
      { id: 'ch04_v04', article: 'das', word: 'Bett', plural: 'die Betten', meaningEn: 'bed' }
    ],
    cloze: [],
    grammar: []
  };
  const allCh = DF.mergeChapters(DF.BUILTIN_CHAPTERS, [customCh4]);
  const ch4Nouns = DF.SessionEngine.getArticleDrillNouns(allCh, ['ch04']);
  assert.deepEqual(Array.from(ch4Nouns, (n) => n.word), ['Tisch', 'Bett']);
  assert.ok(ch4Nouns.every((n) => ['der', 'die', 'das'].includes(n.article)));

  const allNouns = DF.SessionEngine.getArticleDrillNouns(allCh);
  assert.ok(allNouns.length > 20);
  assert.ok(allNouns.every((n) => ['der', 'die', 'das'].includes(n.article)));
});

test('SessionEngine.getShadowingSentences collects vocab, cloze, and grammar sentences including imported chapters', () => {
  const customCh4 = {
    id: 'ch04',
    number: 4,
    titleDe: 'Wohnung',
    titleEn: 'Apartment',
    vocab: [{ id: 'ch04_v01', article: 'der', word: 'Tisch', meaningEn: 'table', exampleDe: 'Der Tisch ist groß.', exampleEn: 'The table is big.' }],
    cloze: [{ id: 'ch04_c01', promptEn: 'Fill:', sentenceParts: ['Das ist ', '.'], answers: ['gut'], wordBank: ['gut'], fullSentenceDe: 'Das ist gut.' }],
    grammar: [{ id: 'ch04_g01', type: 'mcq', grammarTopic: 'Artikel', questionDe: '___ Lampe ist hell.', questionEn: 'Pick:', options: ['Die', 'Der'], correctIndex: 0 }]
  };
  const res = DF.Validator.validateChaptersPayload({ schemaVersion: '1.0', chapters: [customCh4] });
  assert.equal(res.ok, true);
  const sentences = DF.SessionEngine.getShadowingSentences(res.chapters, ['ch04']);
  assert.deepEqual(
    Array.from(sentences, (s) => s.de),
    ['Der Tisch ist groß.', 'Das ist gut.', 'Die Lampe ist hell.']
  );
  assert.deepEqual(
    Array.from(sentences, (s) => s.source),
    ['Example', 'Cloze', 'Grammar']
  );
});

test('Validator strips redundant article prefix from singular noun word and derives missing fullSentenceDe', () => {
  const payload = {
    schemaVersion: '1.0',
    chapters: [{
      id: 'ch05',
      number: 5,
      titleDe: 'Test',
      titleEn: 'Test',
      vocab: [
        { id: 'ch05_v01', article: 'der', word: 'der Stuhl', meaningEn: 'chair' },
        { id: 'ch05_v02', article: 'die', word: 'Die Lampe', meaningEn: 'lamp' }
      ],
      cloze: [
        { id: 'ch05_c01', sentenceParts: ['Ich ', ' Deutsch.'], answers: ['lerne'], wordBank: ['lerne', 'lernst'] }
      ],
      grammar: [
        { id: 'ch05_g01', type: 'conjugation', questionDe: 'Er ___ Kaffee.', infinitive: 'trinken', subject: 'er', answer: 'trinkt' },
        { id: 'ch05_g02', type: 'reorder', tokens: ['gut.', 'ist', 'Das'], correctOrder: ['Das', 'ist', 'gut.'] }
      ]
    }]
  };
  const val = DF.Validator.validateChaptersPayload(payload);
  assert.equal(val.ok, true, val.errors.join('; '));
  assert.equal(val.chapters[0].vocab[0].word, 'Stuhl');
  assert.equal(val.chapters[0].vocab[1].word, 'Lampe');
  assert.equal(val.chapters[0].cloze[0].fullSentenceDe, 'Ich lerne Deutsch.');
  assert.equal(val.chapters[0].grammar[0].fullSentenceDe, 'Er trinkt Kaffee.');
  assert.equal(val.chapters[0].grammar[1].fullSentenceDe, 'Das ist gut.');
});

test('buildSessionQueue cross-mix combines selected chapters, excludes unselected, and filters subMode', () => {
  const customCh4 = {
    id: 'ch04',
    number: 4,
    titleDe: 'Wohnung',
    titleEn: 'Apartment',
    vocab: [{ id: 'ch04_v01', article: 'der', word: 'Tisch', meaningEn: 'table' }],
    cloze: [{ id: 'ch04_c01', sentenceParts: ['Der ', ' ist neu.'], answers: ['Tisch'], wordBank: ['Tisch'] }],
    grammar: [{ id: 'ch04_g01', type: 'mcq', options: ['a', 'b'], correctIndex: 0 }]
  };
  const allCh = DF.mergeChapters(DF.BUILTIN_CHAPTERS, [customCh4]);

  const mixed = DF.SessionEngine.buildSessionQueue({
    chapters: allCh,
    mode: 'cross-mix',
    chapterIds: ['ch01', 'ch04'],
    subMode: 'all',
    state: { srs: {}, exerciseProgress: { cloze: {}, grammar: {} } },
    now: 1_700_000_000_000,
    rng: () => 0.42
  });
  assert.ok(mixed.some((q) => q.chapterId === 'ch01'));
  assert.ok(mixed.some((q) => q.chapterId === 'ch04'));
  assert.ok(mixed.every((q) => q.chapterId === 'ch01' || q.chapterId === 'ch04'));

  const onlyVocab = DF.SessionEngine.buildSessionQueue({
    chapters: allCh,
    mode: 'cross-mix',
    chapterIds: ['ch01', 'ch04'],
    subMode: 'vocab',
    state: { srs: {}, exerciseProgress: { cloze: {}, grammar: {} } },
    now: 1_700_000_000_000,
    rng: () => 0.1
  });
  assert.equal(onlyVocab.length, 13);
  assert.ok(onlyVocab.every((q) => q.kind === 'vocab'));
});

test('DEFAULT_SETTINGS and backup preserve audioFirstMode, articleBlitzSeconds, and bestArticleStreak', () => {
  assert.equal(DF.DEFAULT_SETTINGS.audioFirstMode, false);
  assert.equal(DF.DEFAULT_SETTINGS.articleBlitzSeconds, 2);

  const exported = DF.buildBackupObject({
    settings: { ...DF.DEFAULT_SETTINGS, audioFirstMode: true, articleBlitzSeconds: 3.5 },
    srs: {},
    exerciseProgress: { cloze: {}, grammar: {} },
    activeSession: null,
    customChapters: [],
    stats: { bestArticleStreak: 14 }
  });
  const res = DF.Validator.validateBackupPayload(JSON.stringify(exported));
  assert.equal(res.ok, true);
  assert.equal(res.backup.settings.audioFirstMode, true);
  assert.equal(res.backup.settings.articleBlitzSeconds, 3.5);
  assert.equal(res.backup.stats.bestArticleStreak, 14);
});

test('OBSIDIAN_PROMPT_TEMPLATE documents all required schema and feature fields', () => {
  for (const token of [
    /Speed Article Drill/i,
    /Shadowing/i,
    /Audio-First/i,
    /Cross-Chapter Mix/i,
    /sentenceParts/,
    /grammarTopic/,
    /questionDe/,
    /questionEn/,
    /fullSentenceDe/,
    /explanationEn/,
    /explanationDe/
  ]) {
    assert.match(DF.OBSIDIAN_PROMPT_TEMPLATE, token);
  }
});

test('index.html contains zero Chinese/CJK characters (pure EN/DE bilingual)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(/[\u4e00-\u9fff]/.test(html), false, 'Expected zero CJK characters in index.html');
});

test('index.html prevents mobile double-tap and focus zoom via viewport and CSS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /maximum-scale=1\.0/);
  assert.match(html, /user-scalable=no/);
  assert.match(html, /\*, \*::before, \*::after \{[\s\S]*?touch-action:\s*manipulation;/);
  assert.match(html, /\.textarea-input \{[\s\S]*?font-size:\s*16px;/);
  assert.match(html, /addEventListener\('dblclick'/);
  assert.match(html, /addEventListener\('gesturestart'/);
});

test('buildSessionQueue supports dedicated audio-first mode for all chapters and single chapter', () => {
  const allQueue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    mode: 'audio-first',
    chapterIds: DF.BUILTIN_CHAPTERS.map((c) => c.id),
    state: { srs: {}, exerciseProgress: { cloze: {}, grammar: {} } },
    now: 1_700_000_000_000,
    rng: () => 0.33
  });
  assert.equal(allQueue.length, 36);
  assert.ok(allQueue.every((q) => q.kind === 'vocab'));

  const ch2Queue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    chapterId: 'ch02',
    mode: 'audio-first',
    chapterIds: ['ch02'],
    state: { srs: {}, exerciseProgress: { cloze: {}, grammar: {} } },
    now: 1_700_000_000_000,
    rng: () => 0.5
  });
  assert.equal(ch2Queue.length, 12);
  assert.ok(ch2Queue.every((q) => q.kind === 'vocab' && q.chapterId === 'ch02'));
});

test('sample JSON matches BUILTIN_CHAPTERS and satisfies all feature quality invariants', () => {
  const sampleRaw = fs.readFileSync(
    path.join(ROOT, 'sample-chapters', 'kapitel_01_03_starter.json'),
    'utf8'
  );
  const sample = JSON.parse(sampleRaw);
  const builtinPlain = JSON.parse(JSON.stringify(DF.BUILTIN_CHAPTERS));
  assert.deepEqual(sample.chapters, builtinPlain);

  const leakRe = /\b(kapitel|chapter|ch0?\d)\b/i;
  for (const ch of sample.chapters) {
    const drillNouns = DF.SessionEngine.getArticleDrillNouns([ch]);
    assert.ok(drillNouns.length > 0, `${ch.id} must supply singular nouns for Speed Article Drill`);

    for (const v of ch.vocab) {
      if (['der', 'die', 'das'].includes(v.article)) {
        assert.equal(new RegExp('^' + v.article + '\\s+', 'i').test(v.word), false, `${v.id} repeats article in word`);
      }
      if (v.article === 'die (Pl.)') {
        assert.equal(/^die\s+/i.test(v.word), false, `${v.id} repeats die in plural-only word`);
      }
      assert.ok(v.exampleDe && v.exampleEn, `${v.id} must include exampleDe and exampleEn`);
      if (v.partOfSpeech.includes('Adjektiv')) {
        assert.equal(v.plural, '', `${v.id} adjective plural should be empty`);
      }
    }

    for (const cl of ch.cloze) {
      assert.ok(cl.sentenceParts.every((p) => !p.includes('___')), `${cl.id} sentenceParts must not contain ___`);
      for (const a of cl.answers) {
        assert.ok(cl.wordBank.includes(a), `${cl.id} wordBank missing exact answer ${a}`);
      }
      const assembled = cl.sentenceParts.reduce((acc, part, idx) => acc + part + (idx < cl.answers.length ? cl.answers[idx] : ''), '');
      assert.equal(cl.fullSentenceDe, assembled, `${cl.id} fullSentenceDe must match assembled sentence`);
      assert.equal(leakRe.test(cl.promptEn || ''), false, `${cl.id} promptEn leaks chapter number`);
    }

    for (const g of ch.grammar) {
      assert.ok(g.fullSentenceDe && g.fullSentenceDe.trim(), `${g.id} must include explicit fullSentenceDe`);
      assert.equal(/___|\/|\.\.\./.test(g.fullSentenceDe), false, `${g.id} fullSentenceDe has placeholder: ${g.fullSentenceDe}`);
      assert.equal(leakRe.test(g.questionEn || ''), false, `${g.id} questionEn leaks chapter number`);
      assert.equal(leakRe.test(g.questionDe || ''), false, `${g.id} questionDe leaks chapter number`);
      if (g.type === 'conjugation' && Array.isArray(g.options)) {
        assert.equal(g.options[g.correctIndex], g.answer, `${g.id} options[correctIndex] must equal answer`);
      }
      if (g.type === 'reorder') {
        assert.ok(!g.questionDe, `${g.id} reorder must omit questionDe`);
        assert.notDeepEqual(g.tokens, g.correctOrder, `${g.id} reorder tokens must be shuffled`);
        assert.deepEqual([...g.tokens].sort(), [...g.correctOrder].sort(), `${g.id} reorder tokens must match correctOrder`);
      }
    }
  }

  const shadowing = DF.SessionEngine.getShadowingSentences(DF.BUILTIN_CHAPTERS);
  assert.ok(shadowing.length > 0);
  for (const s of shadowing) {
    assert.equal(/___|\/|\.\.\./.test(s.de), false, `Shadowing sentence contains placeholder: ${s.de}`);
  }
});

test('Validator derives multi-blank grammar fullSentenceDe, filters unresolvable blanks, and strips die (Pl.) prefix', () => {
  const payload = {
    schemaVersion: '1.0',
    chapters: [{
      id: 'ch06',
      number: 6,
      titleDe: 'Zeit',
      titleEn: 'Time',
      vocab: [
        { id: 'ch06_v01', article: 'die (Pl.)', word: 'die Möbel', plural: 'nur Plural', meaningEn: 'furniture' }
      ],
      cloze: [],
      grammar: [
        {
          id: 'ch06_g01',
          type: 'mcq',
          questionDe: 'Wir treffen uns ___ Samstag ___ 14 Uhr.',
          options: ['um / am', 'am / um'],
          correctIndex: 1
        },
        {
          id: 'ch06_g02',
          type: 'mcq',
          questionDe: 'Der Unterricht ___ um 8:30 Uhr ___.',
          options: ['anfängt ... /', 'fängt ... an'],
          correctIndex: 1
        },
        {
          id: 'ch06_g03',
          type: 'mcq',
          questionDe: 'Er ___ heute ___ morgen ___.',
          options: ['ein / zwei'],
          correctIndex: 0
        }
      ]
    }]
  };
  // Use 2 options for ch06_g03 to satisfy validator min 2 options
  payload.chapters[0].grammar[2].options.push('a / b');
  const val = DF.Validator.validateChaptersPayload(payload);
  assert.equal(val.ok, true, val.errors.join('; '));
  assert.equal(val.chapters[0].vocab[0].word, 'Möbel');
  assert.equal(val.chapters[0].grammar[0].fullSentenceDe, 'Wir treffen uns am Samstag um 14 Uhr.');
  assert.equal(val.chapters[0].grammar[1].fullSentenceDe, 'Der Unterricht fängt um 8:30 Uhr an.');
  assert.equal(val.chapters[0].grammar[2].fullSentenceDe, '');

  const shadows = DF.SessionEngine.getShadowingSentences(val.chapters);
  assert.deepEqual(
    Array.from(shadows, (s) => s.de),
    ['Wir treffen uns am Samstag um 14 Uhr.', 'Der Unterricht fängt um 8:30 Uhr an.']
  );
});

test('UI hides scrollbars globally, shows only Forgot/Fuzzy/Mastered on rating dock, and suppresses rating toasts', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /scrollbar-width:\s*none;/);
  assert.match(html, /-ms-overflow-style:\s*none;/);
  assert.match(html, /\*::-webkit-scrollbar[\s\S]*?display:\s*none;/);
  assert.match(html, /\.vocab-search-input\s*\{[\s\S]*?font-size:\s*16px;/);

  const dockMatch = html.match(/dock\.innerHTML\s*=\s*'<div class="rating-grid">'([\s\S]*?)'<\/div>';/);
  assert.ok(dockMatch, 'Expected rating-grid markup inside renderFlashcardExercise');
  const dockSnippet = dockMatch[1];
  assert.match(dockSnippet, />Forgot</);
  assert.match(dockSnippet, />Fuzzy</);
  assert.match(dockSnippet, />Mastered</);
  assert.doesNotMatch(dockSnippet, /r-de|r-sub|Vergessen|Unsicher|Gewusst|predictRatingLabels/);

  const handlerMatch = html.match(/function handleVocabRating\([\s\S]*?\n      \}/);
  assert.ok(handlerMatch, 'Expected handleVocabRating function');
  assert.doesNotMatch(handlerMatch[0], /showToast\(/);
});

test('SessionEngine.filterVocabularyEntries supports German, English, plural, umlaut-folding, chapter, and status filters', () => {
  const now = 1_700_000_000_000;
  const entries = [];
  for (const ch of DF.BUILTIN_CHAPTERS) {
    for (const v of ch.vocab) {
      const rec = DF.SRS.getDefaultRecord();
      if (v.word === 'Frühstück') {
        rec.masteryCount = 3;
        rec.reviewCount = 3;
        rec.status = 'mastered';
        rec.nextReviewAt = now + 7 * DF.SRS.DAY_MS;
      } else if (v.word === 'Tisch') {
        rec.masteryCount = 0;
        rec.reviewCount = 1;
        rec.lapseCount = 1;
        rec.status = 'learning';
        rec.nextReviewAt = now - 1000;
      }
      entries.push({ vocab: v, chapter: ch, rec });
    }
  }

  const byWord = (q, filter = 'all') =>
    Array.from(DF.SessionEngine.filterVocabularyEntries(entries, filter, q, now), (e) => e.vocab.word);

  assert.deepEqual(byWord('Tisch'), ['Tisch']);
  assert.deepEqual(byWord('der Name'), ['Name']);
  assert.deepEqual(byWord('coffee'), ['Kaffee', 'Morgen']);
  assert.deepEqual(byWord('delicious'), ['lecker']);
  assert.deepEqual(byWord('Städte'), ['Stadt']);
  assert.deepEqual(byWord('Fruehstueck'), ['Frühstück']);
  assert.deepEqual(byWord('fruhstuck'), ['Frühstück']);
  assert.deepEqual(byWord('heissen'), ['heißen']);
  assert.equal(byWord('Ch 2').length, 12);
  assert.deepEqual(byWord('tisch', 'due'), ['Tisch']);
  assert.deepEqual(byWord('tisch', 'lapsed'), ['Tisch']);
  assert.deepEqual(byWord('fruhstuck', 'mastered'), ['Frühstück']);
  assert.deepEqual(byWord('fruhstuck', 'due'), []);
  assert.deepEqual(byWord('zzzznotaword'), []);
});

test('SRS.recordArticleDrillMiss updates due, lapse, and resets mastered nouns into Review', () => {
  const now = 1_700_000_000_000;

  // Missing a brand-new noun marks it lapsed and immediately due
  const missedNew = DF.SRS.recordArticleDrillMiss(undefined, now);
  assert.equal(missedNew.masteryCount, 0);
  assert.equal(missedNew.reviewCount, 1);
  assert.equal(missedNew.lapseCount, 1);
  assert.equal(missedNew.status, 'learning');
  assert.equal(missedNew.nextReviewAt, now);
  assert.equal(DF.SRS.isWordDue(missedNew, now), true);

  // Missing a 3/3 mastered noun resets mastery and brings it back into Due & Hard Review
  const masteredRec = {
    masteryCount: 3,
    reviewCount: 4,
    lapseCount: 0,
    status: 'mastered',
    lastReviewedAt: now - DF.SRS.DAY_MS,
    nextReviewAt: now + 7 * DF.SRS.DAY_MS,
    consolidationLevel: 1
  };
  const missedMastered = DF.SRS.recordArticleDrillMiss(masteredRec, now);
  assert.equal(missedMastered.masteryCount, 0);
  assert.equal(missedMastered.reviewCount, 5);
  assert.equal(missedMastered.lapseCount, 1);
  assert.equal(missedMastered.status, 'learning');
  assert.equal(missedMastered.consolidationLevel, 0);
  assert.equal(missedMastered.nextReviewAt, now);

  const testState = {
    srs: { ch02_v08: missedMastered }, // der Tisch
    exerciseProgress: { cloze: {}, grammar: {} }
  };
  const stats = DF.computeGlobalStats(DF.BUILTIN_CHAPTERS, testState, now);
  assert.equal(stats.dueVocab, 1);
  assert.equal(stats.lapsedWords, 1);
  assert.equal(stats.hardCount, 1);

  const dueQueue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    mode: 'due-all',
    state: testState,
    now
  });
  assert.deepEqual(Array.from(dueQueue, (q) => q.itemId), ['ch02_v08']);

  const hardQueue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    mode: 'lapsed-all',
    state: testState,
    now
  });
  assert.deepEqual(Array.from(hardQueue, (q) => q.itemId), ['ch02_v08']);
});

test('Shadowing.AUDIO_CONSTRAINTS disables WebRTC AEC, NS, and AGC for immediate onset capture', () => {
  const c = DF.Shadowing.AUDIO_CONSTRAINTS;
  assert.equal(c.audio.echoCancellation, false);
  assert.equal(c.audio.noiseSuppression, false);
  assert.equal(c.audio.autoGainControl, false);
  assert.equal(c.audio.channelCount, 1);
});

test('Shadowing.levelShadowingSamples evens quiet first-2s speech with normal speech without boosting silence', () => {
  const sr = 16000;
  const total = sr * 4;
  const input = new Float32Array(total);
  const fillNoise = (start, end, amp) => {
    for (let i = start; i < end; i += 1) {
      input[i] = amp * Math.sin(2 * Math.PI * 63 * i / sr);
    }
  };
  const fillTone = (start, end, amp) => {
    for (let i = start; i < end; i += 1) {
      input[i] = amp * Math.sin(2 * Math.PI * 220 * i / sr);
    }
  };
  const rms = (arr, start, end) => {
    let sq = 0;
    for (let i = start; i < end; i += 1) sq += arr[i] * arr[i];
    return Math.sqrt(sq / (end - start));
  };

  // 0.25s noise, 1.75s quiet speech (0.02), 0.2s pause, 1.6s normal speech (0.20), 0.2s tail noise
  fillNoise(0, 4000, 0.002);
  fillTone(4000, 32000, 0.02);
  fillNoise(32000, 35200, 0.002);
  fillTone(35200, 60800, 0.20);
  fillNoise(60800, 64000, 0.002);

  const out = DF.Shadowing.levelShadowingSamples(input, sr);
  assert.equal(out.length, input.length);

  let maxAbs = 0;
  for (let i = 0; i < out.length; i += 1) {
    assert.equal(Number.isFinite(out[i]), true, `Sample ${i} must be finite`);
    const a = Math.abs(out[i]);
    if (a > maxAbs) maxAbs = a;
  }
  assert.ok(maxAbs <= 0.93, `Peak ${maxAbs} exceeded limiter cap`);

  const quietRms = rms(out, 5000, 31000);
  const normalRms = rms(out, 36200, 59800);
  const headNoiseRms = rms(out, 0, 3500);
  const tailNoiseRms = rms(out, 61300, 64000);
  const ratio = quietRms / normalRms;

  assert.ok(quietRms >= 0.11 && quietRms <= 0.22, `quietRms=${quietRms} out of range`);
  assert.ok(normalRms >= 0.11 && normalRms <= 0.22, `normalRms=${normalRms} out of range`);
  assert.ok(ratio >= 0.75 && ratio <= 1.35, `ratio=${ratio} out of range`);
  assert.ok(headNoiseRms < 0.02, `headNoiseRms=${headNoiseRms} too loud`);
  assert.ok(tailNoiseRms < 0.02, `tailNoiseRms=${tailNoiseRms} too loud`);

  // Near-silence must NOT be amplified into loud noise
  const silent = new Float32Array(sr);
  for (let i = 0; i < sr; i += 1) silent[i] = 0.0002 * Math.sin(2 * Math.PI * 100 * i / sr);
  const silentOut = DF.Shadowing.levelShadowingSamples(silent, sr);
  assert.ok(rms(silentOut, 0, sr) < 0.001, 'Near-silent buffer must stay quiet');
});

test('Shadowing.encodeMonoWavBlob produces a valid 16-bit mono RIFF/WAVE blob', async () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1.0, -1.0]);
  const blob = DF.Shadowing.encodeMonoWavBlob(samples, 16000);
  assert.equal(blob.type, 'audio/wav');
  assert.equal(blob.size, 44 + samples.length * 2);

  const buf = await blob.arrayBuffer();
  const view = new DataView(buf);
  const ascii = (offset, len) => String.fromCharCode(...new Uint8Array(buf, offset, len));
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(view.getUint32(4, true), 36 + samples.length * 2);
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(40, true), samples.length * 2);
  assert.equal(view.getInt16(44, true), 0);
  assert.equal(view.getInt16(46, true), 16384);
  assert.equal(view.getInt16(48, true), -16384);
  assert.equal(view.getInt16(50, true), 32767);
  assert.equal(view.getInt16(52, true), -32768);
});

test('Shadowing.startRecording passes raw audio constraints and falls back only on OverconstrainedError', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch);

  function loadWithMic(getUserMediaImpl) {
    const calls = [];
    class FakeMediaRecorder {
      static isTypeSupported() { return false; }
      constructor(stream) {
        this.stream = stream;
        this.state = 'inactive';
        this.mimeType = 'audio/mp4';
      }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; if (this.onstop) this.onstop(); }
    }
    const fakeStream = { getTracks: () => [{ stop: () => {} }] };
    const sandbox = {
      window: {
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        MediaRecorder: FakeMediaRecorder
      },
      navigator: {
        mediaDevices: {
          getUserMedia: (constraints) => {
            calls.push(constraints);
            return getUserMediaImpl(constraints, fakeStream, calls.length);
          }
        }
      },
      console, Date, Math, JSON, Set, Map, Array, Object, Number, String, Boolean,
      Error, RegExp, Promise, Blob, Float32Array, ArrayBuffer, DataView,
      setTimeout, clearTimeout, setInterval, clearInterval
    };
    vm.createContext(sandbox);
    vm.runInContext(scriptMatch[1], sandbox, { filename: 'index.html' });
    return { shadowing: sandbox.window.DeutschFlow.Shadowing, calls };
  }

  // Case 1: Primary raw constraints succeed on first try
  const okCase = loadWithMic((_c, stream) => Promise.resolve(stream));
  const startedOk = await okCase.shadowing.startRecording({ warmupMs: 0 });
  assert.equal(startedOk, true);
  assert.equal(okCase.calls.length, 1);
  assert.equal(okCase.calls[0].audio.echoCancellation, false);
  assert.equal(okCase.calls[0].audio.noiseSuppression, false);
  assert.equal(okCase.calls[0].audio.autoGainControl, false);
  okCase.shadowing.cleanup();

  // Case 2: OverconstrainedError falls back to { audio: true }
  const fallbackCase = loadWithMic((_c, stream, attempt) => {
    if (attempt === 1) {
      const err = new Error('Unsupported constraint');
      err.name = 'OverconstrainedError';
      return Promise.reject(err);
    }
    return Promise.resolve(stream);
  });
  const startedFallback = await fallbackCase.shadowing.startRecording({ warmupMs: 0 });
  assert.equal(startedFallback, true);
  assert.equal(fallbackCase.calls.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(fallbackCase.calls[1])), { audio: true });
  fallbackCase.shadowing.cleanup();

  // Case 3: NotAllowedError does NOT retry
  let errMsg = '';
  const deniedCase = loadWithMic(() => {
    const err = new Error('Denied');
    err.name = 'NotAllowedError';
    return Promise.reject(err);
  });
  const startedDenied = await deniedCase.shadowing.startRecording({
    warmupMs: 0,
    onError: (m) => { errMsg = m; }
  });
  assert.equal(startedDenied, false);
  assert.equal(deniedCase.calls.length, 1);
  assert.match(errMsg, /permission denied/i);
});

test('SRS blocks early mastered promotion when ts < nextReviewAt and advances once due', () => {
  const t0 = 1_700_000_000_000;
  const first = DF.SRS.rateWord(DF.SRS.getDefaultRecord(), 'mastered', t0).nextRecord;
  assert.equal(first.masteryCount, 1);
  const dueAt = first.nextReviewAt;

  // Reviewing 10 seconds later must NOT skip the 12h window
  const early = DF.SRS.rateWord(first, 'mastered', t0 + 10_000);
  assert.equal(early.nextRecord.masteryCount, 1);
  assert.equal(early.nextRecord.reviewCount, 2);
  assert.equal(early.nextRecord.nextReviewAt, dueAt);
  assert.equal(early.nextRecord.status, 'learning');
  assert.equal(early.reinsertOffset, null);

  // Reviewing at dueAt advances normally to 2/3
  const onTime = DF.SRS.rateWord(early.nextRecord, 'mastered', dueAt);
  assert.equal(onTime.nextRecord.masteryCount, 2);
  assert.equal(onTime.nextRecord.nextReviewAt, dueAt + 2 * DF.SRS.DAY_MS);
});

test('Re-mastered lapsed words exit Hard & Mistakes, lapsed-all queue, and Review lapsed filter', () => {
  const now = 1_700_000_000_000;
  const remasteredRec = {
    masteryCount: 3,
    reviewCount: 6,
    lapseCount: 2,
    status: 'mastered',
    lastReviewedAt: now - 1000,
    nextReviewAt: now + 7 * DF.SRS.DAY_MS,
    consolidationLevel: 0
  };
  const activeLapsedRec = {
    masteryCount: 1,
    reviewCount: 4,
    lapseCount: 1,
    status: 'learning',
    lastReviewedAt: now - 1000,
    nextReviewAt: now - 500,
    consolidationLevel: 0
  };
  const testState = {
    srs: {
      ch01_v01: remasteredRec,
      ch01_v02: activeLapsedRec
    },
    exerciseProgress: { cloze: {}, grammar: {} }
  };

  const stats = DF.computeGlobalStats(DF.BUILTIN_CHAPTERS, testState, now);
  assert.equal(stats.lapsedWords, 1);
  assert.equal(stats.hardCount, 1);

  const lapsedQueue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    mode: 'lapsed-all',
    state: testState,
    now
  });
  assert.deepEqual(Array.from(lapsedQueue, (q) => q.itemId), ['ch01_v02']);

  const entries = [
    { vocab: DF.BUILTIN_CHAPTERS[0].vocab[0], chapter: DF.BUILTIN_CHAPTERS[0], rec: remasteredRec },
    { vocab: DF.BUILTIN_CHAPTERS[0].vocab[1], chapter: DF.BUILTIN_CHAPTERS[0], rec: activeLapsedRec }
  ];
  const filtered = DF.SessionEngine.filterVocabularyEntries(entries, 'lapsed', '', now);
  assert.deepEqual(Array.from(filtered, (e) => e.vocab.id), ['ch01_v02']);
});

test('buildSessionQueue mixed prioritizes unseen words before cooling-down learning words', () => {
  const now = 1_700_000_000_000;
  const ch = DF.BUILTIN_CHAPTERS[0]; // 12 vocab items
  const srs = {};
  // Mark first 8 words as reviewed (not due, still learning)
  for (let i = 0; i < 8; i += 1) {
    srs[ch.vocab[i].id] = {
      masteryCount: 1,
      reviewCount: 1,
      lapseCount: 0,
      status: 'learning',
      lastReviewedAt: now - 1000,
      nextReviewAt: now + 12 * DF.SRS.HOUR_MS
    };
  }
  const queue = DF.SessionEngine.buildSessionQueue({
    chapters: DF.BUILTIN_CHAPTERS,
    chapterId: ch.id,
    mode: 'mixed',
    state: { srs, exerciseProgress: { cloze: {}, grammar: {} } },
    now
  });
  const vocabIds = queue.filter((q) => q.kind === 'vocab').map((q) => q.itemId);
  assert.equal(vocabIds.length, 8);
  // All 4 unseen words (v09..v12) must appear first
  assert.deepEqual(Array.from(vocabIds.slice(0, 4)), ['ch01_v09', 'ch01_v10', 'ch01_v11', 'ch01_v12']);
});

test('Validator enforces cross-chapter ID uniqueness, empty word after strip, cloze multiplicity, conjugation options, and reorder multiset', () => {
  // Cross-chapter collision rejected
  const crossDup = DF.Validator.validateChaptersPayload({
    schemaVersion: '1.0',
    chapters: [{
      id: 'ch04',
      number: 4,
      titleDe: 'Neu',
      titleEn: 'New',
      vocab: [{ id: 'ch01_v01', article: 'der', word: 'Tisch', meaningEn: 'table' }],
      cloze: [],
      grammar: []
    }]
  }, { existingChapters: DF.BUILTIN_CHAPTERS });
  assert.equal(crossDup.ok, false);
  assert.ok(crossDup.errors.some((e) => e.includes('already exists in chapter "ch01"')));

  // Same-chapter update keeps existing IDs without collision
  const sameChUpdate = DF.Validator.validateChaptersPayload({
    schemaVersion: '1.0',
    chapters: [DF.BUILTIN_CHAPTERS[0]]
  }, { existingChapters: DF.BUILTIN_CHAPTERS });
  assert.equal(sameChUpdate.ok, true, sameChUpdate.errors.join('; '));

  // Empty word after stripping article prefix rejected
  const emptyAfterStrip = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      vocab: [{ id: 'ch99_v01', article: 'der', word: 'der   ', meaningEn: 'the' }]
    }]
  });
  assert.equal(emptyAfterStrip.ok, false);
  assert.ok(emptyAfterStrip.errors.some((e) => e.includes('after stripping article prefix')));

  // Duplicate cloze answers require matching multiplicity in wordBank
  const dupAnsCloze = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      cloze: [{
        id: 'ch99_c01',
        sentenceParts: ['Er ', ' da und sie ', ' hier.'],
        answers: ['ist', 'ist'],
        wordBank: ['ist', 'sind', 'bist']
      }]
    }]
  });
  assert.equal(dupAnsCloze.ok, false);
  assert.ok(dupAnsCloze.errors.some((e) => e.includes('missing expected answer "ist"')));

  // Empty answer string in cloze rejected
  const emptyAns = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      cloze: [{
        id: 'ch99_c02',
        sentenceParts: ['A ', ' B'],
        answers: ['   '],
        wordBank: ['a']
      }]
    }]
  });
  assert.equal(emptyAns.ok, false);
  assert.ok(emptyAns.errors.some((e) => e.includes('empty strings')));

  // Conjugation with options missing correctIndex or mismatched answer rejected
  const missingIdx = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      grammar: [{
        id: 'ch99_g01', type: 'conjugation', questionDe: 'Du ___ hier.',
        answer: 'wohnst', options: ['wohne', 'wohnst']
      }]
    }]
  });
  assert.equal(missingIdx.ok, false);
  assert.ok(missingIdx.errors.some((e) => e.includes('correctIndex')));

  const mismatchAns = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      grammar: [{
        id: 'ch99_g02', type: 'conjugation', questionDe: 'Du ___ hier.',
        answer: 'wohnst', options: ['wohne', 'wohnt'], correctIndex: 1
      }]
    }]
  });
  assert.equal(mismatchAns.ok, false);
  assert.ok(mismatchAns.errors.some((e) => e.includes('must match "answer"')));

  // Reorder with different tokens rejected
  const badReorder = DF.Validator.validateChaptersPayload({
    chapters: [{
      id: 'ch99', number: 99, titleDe: 'T', titleEn: 'T',
      grammar: [{
        id: 'ch99_g03', type: 'reorder',
        tokens: ['Ich', 'komme', 'hier.'],
        correctOrder: ['Ich', 'wohne', 'dort.']
      }]
    }]
  });
  assert.equal(badReorder.ok, false);
  assert.ok(badReorder.errors.some((e) => e.includes('exact same tokens')));
});

test('validateBackupPayload rejects array fields and cross-chapter ID collisions; sanitizeActiveSession drops prototype keys', () => {
  const arrBackup = DF.Validator.validateBackupPayload({
    backupVersion: '1.0',
    srs: {},
    exerciseProgress: [],
    settings: [],
    activeSession: []
  });
  assert.equal(arrBackup.ok, false);
  assert.ok(arrBackup.errors.some((e) => e.includes('exerciseProgress')));
  assert.ok(arrBackup.errors.some((e) => e.includes('settings')));
  assert.ok(arrBackup.errors.some((e) => e.includes('activeSession')));

  const collidingBackup = DF.Validator.validateBackupPayload({
    backupVersion: '1.0',
    srs: {},
    exerciseProgress: { cloze: {}, grammar: {} },
    customChapters: [{
      id: 'ch09', number: 9, titleDe: 'K', titleEn: 'K',
      vocab: [{ id: 'ch01_v01', article: 'der', word: 'Stuhl', meaningEn: 'chair' }]
    }]
  });
  assert.equal(collidingBackup.ok, false);
  assert.ok(collidingBackup.errors.some((e) => e.includes('already exists in chapter "ch01"')));

  const protoSess = DF.SessionEngine.sanitizeActiveSession({
    queue: [
      { kind: 'vocab', itemId: 'toString' },
      { kind: 'vocab', itemId: 'constructor' },
      { kind: 'vocab', itemId: '__proto__' }
    ],
    currentIndex: 0
  }, DF.BUILTIN_CHAPTERS);
  assert.equal(protoSess, null);
});

test('TTS.speak suppresses onEnd when interrupted by TTS.stop or a superseding TTS.speak call', () => {
  const utterances = [];
  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.onend = null;
      this.onerror = null;
    }
  }
  const mockSynth = {
    getVoices: () => [{ name: 'Anna', lang: 'de-DE', localService: true, voiceURI: 'anna' }],
    speak: (u) => { utterances.push(u); },
    cancel: () => {
      const last = utterances[utterances.length - 1];
      if (last && typeof last.onerror === 'function') {
        last.onerror({ error: 'canceled' });
      }
    }
  };
  const sandbox = {
    window: {
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      speechSynthesis: mockSynth,
      SpeechSynthesisUtterance: MockUtterance
    },
    console, Date, Math, JSON, Set, Map, Array, Object, Number, String, Boolean,
    Error, RegExp, Promise, Blob, setTimeout, clearTimeout, setInterval, clearInterval
  };
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  vm.createContext(sandbox);
  vm.runInContext(match[1], sandbox, { filename: 'index.html' });
  const tts = sandbox.window.DeutschFlow.TTS;

  let firstEnded = false;
  let secondEnded = false;
  const btn1 = { classes: new Set(), classList: { add(c) { this.classes = c; }, remove(c) { btn1.removed = c; } } };
  const btn2 = { removed: null, classList: { add() {}, remove(c) { btn2.removed = c; } } };

  tts.speak('Hallo Welt', 1.0, '', btn1, () => { firstEnded = true; });
  // Superseding speak cancels first utterance asynchronously / synchronously
  tts.speak('Guten Tag', 1.0, '', btn2, () => { secondEnded = true; });
  assert.equal(firstEnded, false);
  // Even if the first utterance later fires onend, it must be ignored
  utterances[0].onend();
  assert.equal(firstEnded, false);
  assert.equal(btn2.removed, null);

  // Stop suppresses second utterance's callback even if onerror/onend fires afterward
  tts.stop();
  utterances[1].onend();
  assert.equal(secondEnded, false);

  // Normal completion fires onEnd
  let thirdEnded = false;
  tts.speak('Danke', 1.0, '', null, () => { thirdEnded = true; });
  utterances[utterances.length - 1].onend();
  assert.equal(thirdEnded, true);
});

test('Shadowing resolves warmup cancellation without hanging and ignores stale async take after restart', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  const recorders = [];
  const decodeResolvers = [];
  let urlSeq = 0;

  class FakeAudioContext {
    constructor() { this.state = 'running'; }
    decodeAudioData(_buf, resolve) {
      decodeResolvers.push(resolve);
    }
  }
  class FakeMediaRecorder {
    static isTypeSupported() { return false; }
    constructor(stream) {
      this.stream = stream;
      this.state = 'inactive';
      this.mimeType = 'audio/mp4';
      this.ondataavailable = null;
      this.onstop = null;
      recorders.push(this);
    }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      if (this.ondataavailable) this.ondataavailable({ data: new Blob(['abc'], { type: 'audio/mp4' }) });
      if (this.onstop) this.onstop();
    }
  }
  let trackStops = 0;
  const fakeStream = { getTracks: () => [{ stop: () => { trackStops += 1; } }] };
  const sandbox = {
    window: {
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      MediaRecorder: FakeMediaRecorder,
      AudioContext: FakeAudioContext
    },
    navigator: {
      mediaDevices: { getUserMedia: () => Promise.resolve(fakeStream) }
    },
    URL: {
      createObjectURL: () => 'blob:take-' + (++urlSeq),
      revokeObjectURL: () => {}
    },
    console, Date, Math, JSON, Set, Map, Array, Object, Number, String, Boolean,
    Error, RegExp, Promise, Blob, Float32Array, ArrayBuffer, DataView,
    setTimeout, clearTimeout, setInterval, clearInterval
  };
  vm.createContext(sandbox);
  vm.runInContext(scriptMatch[1], sandbox, { filename: 'index.html' });
  const sh = sandbox.window.DeutschFlow.Shadowing;

  // Case 1: stopRecording during warmupMs > 0 resolves startRecording() to false promptly
  const warmupPromise = sh.startRecording({ warmupMs: 5000 });
  await new Promise((r) => setTimeout(r, 15));
  sh.stopRecording();
  const warmupResult = await Promise.race([
    warmupPromise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('warmupPromise hung!')), 500))
  ]);
  assert.equal(warmupResult, false);

  // Case 2: Slow normalizeRecordedBlob from Take 1 is discarded once Take 2 starts
  const stops = [];
  await sh.startRecording({
    warmupMs: 0,
    slotKey: 's1',
    onStop: (res) => stops.push({ take: 1, res })
  });
  sh.stopRecording();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(decodeResolvers.length, 1);

  await sh.startRecording({
    warmupMs: 0,
    slotKey: 's1',
    onStop: (res) => stops.push({ take: 2, res })
  });
  // Finish Take 1 decode AFTER Take 2 started
  decodeResolvers[0]({
    numberOfChannels: 1,
    length: 10,
    sampleRate: 16000,
    getChannelData: () => new Float32Array(10)
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(stops.length, 0, 'Stale Take 1 must not invoke onStop during active Take 2');
  assert.equal(sh.isRecording(), true);

  // Finish Take 2 normally
  sh.stopRecording();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(decodeResolvers.length, 2);
  decodeResolvers[1]({
    numberOfChannels: 1,
    length: 10,
    sampleRate: 16000,
    getChannelData: () => new Float32Array(10)
  });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(stops.length, 1);
  assert.equal(stops[0].take, 2);

  // Case 3: cleanup() while actively recording immediately stops tracks and clears recording state
  const stopsBeforeCleanup = trackStops;
  await sh.startRecording({ warmupMs: 0, slotKey: 's2' });
  assert.equal(sh.isRecording(), true);
  sh.cleanup();
  assert.equal(sh.isRecording(), false);
  assert.ok(trackStops > stopsBeforeCleanup, 'cleanup() must immediately stop active mic tracks');
});
