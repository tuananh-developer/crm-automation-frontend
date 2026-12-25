import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import ts from 'typescript';

const frontendRoot = path.resolve(import.meta.dirname, '..');

function loadTsModule(relativePath) {
  const fullPath = path.join(frontendRoot, relativePath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: fullPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const mod = new Module(fullPath);
  mod.filename = fullPath;
  mod.paths = Module._nodeModulePaths(path.dirname(fullPath));

  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith('@/')) {
      const target = path.join(frontendRoot, request.slice(2));
      return originalResolve.call(this, target, parent, isMain, options);
    }
    return originalResolve.call(this, request, parent, isMain, options);
  };

  try {
    mod._compile(compiled.outputText, fullPath);
  } finally {
    Module._resolveFilename = originalResolve;
  }

  return mod.exports;
}

const {
  checkTranscriptStuck,
  evaluatePollingInterval,
  evaluateTimedPollingInterval,
  getPersistedQualificationRunId,
  getPersistedTranscriptId,
  getQualificationRunStorageKey,
  getTranscriptStatusBadgeTone,
  isTranscriptProcessingActive,
  isTranscriptProcessingDone,
  isTranscriptProcessingFailed,
  isWorkflowRunActive,
  isWorkflowRunFailed,
  MAX_POLL_ATTEMPTS,
  MAX_POLL_DURATION_MS,
  POLL_INTERVAL_MS,
  setPersistedQualificationRunId,
  setPersistedTranscriptId,
} = loadTsModule('lib/workflow-polling.ts');

const {
  getNextBestActionStatusPollingInterval,
  isNextBestActionWorkflowTerminal,
  NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS,
  NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS,
} = loadTsModule('lib/next-best-action-run.ts');

test('isWorkflowRunActive and isWorkflowRunFailed handle backend WorkflowStatus values', () => {
  assert.equal(isWorkflowRunActive('PENDING'), true);
  assert.equal(isWorkflowRunActive('RUNNING'), true);
  assert.equal(isWorkflowRunActive('SUCCESS'), false);
  assert.equal(isWorkflowRunActive('PARTIAL'), false);
  assert.equal(isWorkflowRunActive('FAILED'), false);
  assert.equal(isWorkflowRunActive('CANCELLED'), false);

  assert.equal(isWorkflowRunFailed('FAILED'), true);
  assert.equal(isWorkflowRunFailed('CANCELLED'), true);
  assert.equal(isWorkflowRunFailed('RUNNING'), false);
  assert.equal(isWorkflowRunFailed('SUCCESS'), false);
});

test('evaluatePollingInterval continues through PENDING -> RUNNING and stops on SUCCESS or FAILED', () => {
  const pendingStep = evaluatePollingInterval({
    queryStatus: 'success',
    workflowStatus: 'PENDING',
    isActive: isWorkflowRunActive,
    pollAttempts: 0,
  });
  assert.deepEqual(pendingStep, {
    nextInterval: POLL_INTERVAL_MS,
    nextAttempts: 1,
    timedOut: false,
  });

  const runningStep = evaluatePollingInterval({
    queryStatus: 'success',
    workflowStatus: 'RUNNING',
    isActive: isWorkflowRunActive,
    pollAttempts: pendingStep.nextAttempts,
  });
  assert.deepEqual(runningStep, {
    nextInterval: POLL_INTERVAL_MS,
    nextAttempts: 2,
    timedOut: false,
  });

  const successStep = evaluatePollingInterval({
    queryStatus: 'success',
    workflowStatus: 'SUCCESS',
    isActive: isWorkflowRunActive,
    pollAttempts: runningStep.nextAttempts,
  });
  assert.deepEqual(successStep, {
    nextInterval: false,
    nextAttempts: 0,
    timedOut: false,
  });

  const failedStep = evaluatePollingInterval({
    queryStatus: 'success',
    workflowStatus: 'FAILED',
    isActive: isWorkflowRunActive,
    pollAttempts: runningStep.nextAttempts,
  });
  assert.deepEqual(failedStep, {
    nextInterval: false,
    nextAttempts: 0,
    timedOut: false,
  });

  const timedOutStep = evaluatePollingInterval({
    queryStatus: 'success',
    workflowStatus: 'RUNNING',
    isActive: isWorkflowRunActive,
    pollAttempts: MAX_POLL_ATTEMPTS,
  });
  assert.deepEqual(timedOutStep, {
    nextInterval: false,
    nextAttempts: MAX_POLL_ATTEMPTS,
    timedOut: true,
  });
});

test('WF06 and WF07 polling continues while queued or running and stops after terminal states', () => {
  for (const workflowName of ['WF06', 'WF07']) {
    let attempts = 0;
    for (const workflowStatus of ['PENDING', 'RUNNING']) {
      const step = evaluatePollingInterval({
        queryStatus: 'success',
        workflowStatus,
        isActive: isWorkflowRunActive,
        pollAttempts: attempts,
      });
      assert.equal(step.nextInterval, POLL_INTERVAL_MS, `${workflowName} ${workflowStatus}`);
      attempts = step.nextAttempts;
    }

    for (const workflowStatus of ['SUCCESS', 'FAILED', 'CANCELLED']) {
      const terminalStep = evaluatePollingInterval({
        queryStatus: 'success',
        workflowStatus,
        isActive: isWorkflowRunActive,
        pollAttempts: attempts,
      });
      assert.equal(terminalStep.nextInterval, false, `${workflowName} ${workflowStatus}`);
      assert.equal(terminalStep.nextAttempts, 0);
    }
  }
});

test('evaluateTimedPollingInterval does not time out prematurely across repeated evaluations', () => {
  const start = 1_000_000;

  // Simulate 50 React Query refetchInterval evaluations within 25 seconds
  let startedAtMs = null;
  for (let i = 0; i < 50; i += 1) {
    const res = evaluateTimedPollingInterval({
      queryStatus: 'success',
      workflowStatus: 'RUNNING',
      isActive: isWorkflowRunActive,
      startedAtMs,
      nowMs: start + i * 500,
    });
    assert.equal(res.nextInterval, POLL_INTERVAL_MS);
    assert.equal(res.timedOut, false);
    startedAtMs = res.nextStartedAtMs;
  }
  assert.equal(startedAtMs, start);

  // Times out once wall-clock duration reaches MAX_POLL_DURATION_MS
  const expired = evaluateTimedPollingInterval({
    queryStatus: 'success',
    workflowStatus: 'RUNNING',
    isActive: isWorkflowRunActive,
    startedAtMs,
    nowMs: start + MAX_POLL_DURATION_MS,
  });
  assert.deepEqual(expired, {
    nextInterval: false,
    nextStartedAtMs: start,
    timedOut: true,
  });

  // Resets on terminal state
  const finished = evaluateTimedPollingInterval({
    queryStatus: 'success',
    workflowStatus: 'SUCCESS',
    isActive: isWorkflowRunActive,
    startedAtMs,
    nowMs: start + 26_000,
  });
  assert.deepEqual(finished, {
    nextInterval: false,
    nextStartedAtMs: null,
    timedOut: false,
  });
});

test('transcript helpers and checkTranscriptStuck support RUNNING, SUCCESS, PARTIAL, COMPLETED, FAILED, CANCELLED', () => {
  assert.equal(isTranscriptProcessingActive('PENDING'), true);
  assert.equal(isTranscriptProcessingActive('RUNNING'), true);
  assert.equal(isTranscriptProcessingActive('PROCESSING'), true);
  assert.equal(isTranscriptProcessingActive('SUCCESS'), false);

  assert.equal(isTranscriptProcessingDone('COMPLETED'), true);
  assert.equal(isTranscriptProcessingDone('SUCCESS'), true);
  assert.equal(isTranscriptProcessingDone('PARTIAL'), true);
  assert.equal(isTranscriptProcessingDone('RUNNING'), false);

  assert.equal(isTranscriptProcessingFailed('FAILED'), true);
  assert.equal(isTranscriptProcessingFailed('CANCELLED'), true);

  assert.equal(getTranscriptStatusBadgeTone('RUNNING', false), 'info');
  assert.equal(getTranscriptStatusBadgeTone('RUNNING', true), 'warning');
  assert.equal(getTranscriptStatusBadgeTone('SUCCESS'), 'success');
  assert.equal(getTranscriptStatusBadgeTone('COMPLETED'), 'success');
  assert.equal(getTranscriptStatusBadgeTone('PARTIAL'), 'warning');
  assert.equal(getTranscriptStatusBadgeTone('FAILED'), 'danger');
  assert.equal(getTranscriptStatusBadgeTone('CANCELLED'), 'danger');

  assert.equal(
    checkTranscriptStuck(
      {
        transcriptId: 'tx-1',
        processingStatus: 'RUNNING',
        redactedContent: '',
        sourceType: 'CALL',
        summary: null,
        createdAt: new Date(1_000).toISOString(),
      },
      false,
      'tx-1',
      65_000,
    ),
    true,
  );

  assert.equal(
    checkTranscriptStuck(
      {
        transcriptId: 'tx-1',
        processingStatus: 'SUCCESS',
        redactedContent: '',
        sourceType: 'CALL',
        summary: null,
        createdAt: new Date(1_000).toISOString(),
      },
      true,
      'tx-1',
      120_000,
    ),
    false,
  );
});

test('persist and restore lastTranscriptId per customerId across remount/reload and URL param override', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };

  setPersistedTranscriptId('cust-1', 'transcript-123', mockStorage);
  setPersistedTranscriptId('cust-2', 'transcript-999', mockStorage);

  assert.equal(
    getPersistedTranscriptId('cust-1', { storage: mockStorage }),
    'transcript-123',
  );
  assert.equal(
    getPersistedTranscriptId('cust-2', { storage: mockStorage }),
    'transcript-999',
  );
  assert.equal(
    getPersistedTranscriptId('cust-1', {
      storage: mockStorage,
      search: '?tab=conversations&transcriptId=transcript-from-url',
    }),
    'transcript-from-url',
  );

  setPersistedTranscriptId('cust-1', null, mockStorage);
  assert.equal(
    getPersistedTranscriptId('cust-1', { storage: mockStorage }),
    null,
  );
});


test('persist and restore the latest qualification WorkflowRun independently for each lead', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };

  setPersistedQualificationRunId('lead-1', 'run-123', mockStorage);
  setPersistedQualificationRunId('lead-2', 'run-999', mockStorage);

  assert.equal(
    getQualificationRunStorageKey('lead-1'),
    'crm:lead-qualification:last-workflow-run:lead-1',
  );
  assert.equal(
    getPersistedQualificationRunId('lead-1', mockStorage),
    'run-123',
  );
  assert.equal(
    getPersistedQualificationRunId('lead-2', mockStorage),
    'run-999',
  );

  setPersistedQualificationRunId('lead-1', '   ', mockStorage);
  assert.equal(getPersistedQualificationRunId('lead-1', mockStorage), null);
  assert.equal(getPersistedQualificationRunId('lead-2', mockStorage), 'run-999');
});


test('WF10 treats PARTIAL, SUCCESS, FAILED and CANCELLED as terminal workflow states', () => {
  assert.equal(isNextBestActionWorkflowTerminal('PENDING'), false);
  assert.equal(isNextBestActionWorkflowTerminal('RUNNING'), false);
  assert.equal(isNextBestActionWorkflowTerminal('PARTIAL'), true);
  assert.equal(isNextBestActionWorkflowTerminal('SUCCESS'), true);
  assert.equal(isNextBestActionWorkflowTerminal('FAILED'), true);
  assert.equal(isNextBestActionWorkflowTerminal('CANCELLED'), true);
  assert.equal(isNextBestActionWorkflowTerminal(null), false);
});

test('WF10 status polling continues for active runs and stops on terminal state, errors or timeout', () => {
  assert.equal(
    getNextBestActionStatusPollingInterval({
      queryStatus: 'success',
      workflowStatus: 'PENDING',
    }),
    NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS,
  );
  assert.equal(
    getNextBestActionStatusPollingInterval({
      queryStatus: 'success',
      workflowStatus: 'RUNNING',
    }),
    NEXT_BEST_ACTION_STATUS_POLL_INTERVAL_MS,
  );
  for (const workflowStatus of ['PARTIAL', 'SUCCESS', 'FAILED', 'CANCELLED']) {
    assert.equal(
      getNextBestActionStatusPollingInterval({
        queryStatus: 'success',
        workflowStatus,
      }),
      false,
    );
  }
  assert.equal(
    getNextBestActionStatusPollingInterval({
      queryStatus: 'error',
      workflowStatus: 'RUNNING',
    }),
    false,
  );
  assert.equal(
    getNextBestActionStatusPollingInterval({
      queryStatus: 'success',
      workflowStatus: 'RUNNING',
      timedOut: true,
    }),
    false,
  );
  assert.equal(NEXT_BEST_ACTION_STATUS_POLL_TIMEOUT_MS, 180_000);
});
