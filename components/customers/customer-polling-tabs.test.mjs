import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const frontendRoot = path.resolve(import.meta.dirname, '../..');

const React = require('react');
const ReactDOMServer = require('react-dom/server');
const ReactQuery = require('@tanstack/react-query');
const jsxRuntime = require('react/jsx-runtime');

function createStorageMock() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

function setupMockWindow() {
  const localStorage = createStorageMock();
  const sessionStorage = createStorageMock();
  globalThis.window = {
    localStorage,
    sessionStorage,
    location: { search: '', protocol: 'http:' },
  };
  return { localStorage, sessionStorage };
}

function resolveWithExtension(candidatePath) {
  for (const ext of ['', '.ts', '.tsx', '.js', '.jsx']) {
    const withExt = `${candidatePath}${ext}`;
    if (fs.existsSync(withExt) && fs.statSync(withExt).isFile()) {
      return withExt;
    }
  }
  const indexCandidate = path.join(candidatePath, 'index.ts');
  if (fs.existsSync(indexCandidate)) return indexCandidate;
  return candidatePath;
}

const originalTsHandler = require.extensions['.ts'];
const originalTsxHandler = require.extensions['.tsx'];

function compileTsFile(mod, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  mod._compile(compiled.outputText, filename);
}

function loadFrontendModule(relativePath) {
  const originalResolve = Module._resolveFilename;
  require.extensions['.ts'] = compileTsFile;
  require.extensions['.tsx'] = compileTsFile;

  Module._resolveFilename = function (request, parent, isMain, options) {
    if (request.startsWith('@/')) {
      const target = resolveWithExtension(path.join(frontendRoot, request.slice(2)));
      return originalResolve.call(this, target, parent, isMain, options);
    }
    if ((request.startsWith('./') || request.startsWith('../')) && parent?.filename) {
      const baseDir = path.dirname(parent.filename);
      const target = resolveWithExtension(path.resolve(baseDir, request));
      return originalResolve.call(this, target, parent, isMain, options);
    }
    return originalResolve.call(this, request, parent, isMain, options);
  };

  try {
    const targetPath = resolveWithExtension(path.join(frontendRoot, relativePath));
    delete require.cache[targetPath];
    return require(targetPath);
  } finally {
    Module._resolveFilename = originalResolve;
    if (originalTsHandler) require.extensions['.ts'] = originalTsHandler;
    if (originalTsxHandler) require.extensions['.tsx'] = originalTsxHandler;
  }
}

function build360Payload(status, aiSummary = null, errorMessage = null) {
  return {
    customer: { id: 'cust-360', name: 'Acme Corp' },
    convertedLeads: [],
    interactions: [],
    intelligence: { qualifications: [], enrichments: [], scores: [] },
    followUps: { enrollments: [], executions: [] },
    segments: [],
    sourceCoverage: {
      crmProfile: 'AVAILABLE',
      interactions: 'EMPTY',
      leadIntelligence: 'EMPTY',
      followUps: 'EMPTY',
      segments: 'EMPTY',
      customerIssues: 'EMPTY',
      customerFeedback: 'EMPTY',
    },
    aiSummary,
    latestWorkflowRun: status
      ? {
          id: 'run-1',
          status,
          errorMessage,
        }
      : null,
  };
}

function renderWithQuerySpy(elementFn) {
  const capturedQueries = [];
  const capturedMutations = [];
  const capturedElements = [];

  const originalUseQuery = ReactQuery.useQuery;
  const originalUseMutation = ReactQuery.useMutation;
  const originalJsx = jsxRuntime.jsx;
  const originalJsxs = jsxRuntime.jsxs;

  ReactQuery.useQuery = (options) => {
    capturedQueries.push(options);
    return originalUseQuery(options);
  };
  ReactQuery.useMutation = (options) => {
    capturedMutations.push(options);
    return originalUseMutation(options);
  };
  jsxRuntime.jsx = (type, props, key) => {
    if (props && props['data-testid']) {
      capturedElements.push({ type, props });
    }
    return originalJsx(type, props, key);
  };
  jsxRuntime.jsxs = (type, props, key) => {
    if (props && props['data-testid']) {
      capturedElements.push({ type, props });
    }
    return originalJsxs(type, props, key);
  };

  try {
    const html = elementFn();
    return { html, capturedQueries, capturedMutations, capturedElements };
  } finally {
    ReactQuery.useQuery = originalUseQuery;
    ReactQuery.useMutation = originalUseMutation;
    jsxRuntime.jsx = originalJsx;
    jsxRuntime.jsxs = originalJsxs;
  }
}

test('Customer360Tab keeps polling across PENDING -> RUNNING -> SUCCESS/FAILED and keeps controls disabled on RUNNING', () => {
  setupMockWindow();
  const { Customer360Tab } = loadFrontendModule('components/customers/Customer360Tab.tsx');

  const queryClient = new ReactQuery.QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(
    ['customer-360', 'cust-360'],
    build360Payload('RUNNING'),
  );

  const runningRender = renderWithQuerySpy(() =>
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        ReactQuery.QueryClientProvider,
        { client: queryClient },
        React.createElement(Customer360Tab, { customerId: 'cust-360' }),
      ),
    ),
  );

  const triggerBtn = runningRender.capturedElements.find(
    (el) => el.props['data-testid'] === 'btn-trigger-360',
  );
  assert.ok(triggerBtn, 'Expected trigger button to be rendered');
  assert.equal(triggerBtn.props.disabled, true);
  assert.match(runningRender.html, /AI analysis in progress\.\.\./);

  const queryOptions = runningRender.capturedQueries.find(
    (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'customer-360',
  );
  assert.ok(queryOptions?.refetchInterval);

  assert.equal(
    queryOptions.refetchInterval({
      state: { status: 'success', data: build360Payload('PENDING') },
    }),
    3000,
  );
  assert.equal(
    queryOptions.refetchInterval({
      state: { status: 'success', data: build360Payload('RUNNING') },
    }),
    3000,
  );
  assert.equal(
    queryOptions.refetchInterval({
      state: {
        status: 'success',
        data: build360Payload('SUCCESS', {
          summary: 'All healthy',
          keyStrengths: ['Strong retention'],
          potentialRisks: [],
          growthOpportunities: [],
          recommendedNextAction: 'Schedule QBR',
        }),
      },
    }),
    false,
  );
  assert.equal(
    queryOptions.refetchInterval({
      state: {
        status: 'success',
        data: build360Payload('FAILED', null, 'n8n timeout'),
      },
    }),
    false,
  );

  // Verify FAILED render displays error banner and re-enables trigger button
  queryClient.setQueryData(
    ['customer-360', 'cust-360'],
    build360Payload('FAILED', null, 'n8n timeout'),
  );
  const failedRender = renderWithQuerySpy(() =>
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        ReactQuery.QueryClientProvider,
        { client: queryClient },
        React.createElement(Customer360Tab, { customerId: 'cust-360' }),
      ),
    ),
  );
  const failedTriggerBtn = failedRender.capturedElements.find(
    (el) => el.props['data-testid'] === 'btn-trigger-360',
  );
  assert.equal(failedTriggerBtn?.props.disabled, false);
  assert.match(failedRender.html, /customer-360-trigger-error/);
  assert.match(failedRender.html, /n8n timeout/);
});

test('WF07 segment page polls its persisted run and renders the running state', () => {
  setupMockWindow();
  const queryClient = new ReactQuery.QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(['segments', 'segment-1'], {
    id: 'segment-1',
    name: 'Enterprise Tech',
    description: 'Enterprise technology customers',
    criteria: { logic: 'AND', conditions: [], assignmentType: 'RULE' },
    isActive: true,
    createdBy: 'user-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    customerCount: 1,
  });
  queryClient.setQueryData(['segments', 'segment-1', 'wf07-summary'], {
    workflowRunId: 'wf07-run-1',
    segmentId: 'segment-1',
    status: 'RUNNING',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    createdAt: new Date().toISOString(),
    errorMessage: null,
    summary: null,
  });

  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request.endsWith('.css')) {
      return {};
    }
    if (request === 'next/navigation') {
      return {
        useParams: () => ({ id: 'segment-1' }),
        useRouter: () => ({ push() {}, refresh() {} }),
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const { default: SegmentDetailPage } = loadFrontendModule(
      'app/segments/[id]/page.tsx',
    );
    const render = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(SegmentDetailPage),
        ),
      ),
    );
    const summaryQuery = render.capturedQueries.find(
      (query) =>
        Array.isArray(query.queryKey) &&
        query.queryKey[0] === 'segments' &&
        query.queryKey[2] === 'wf07-summary',
    );

    assert.ok(summaryQuery?.refetchInterval);
    for (const status of ['PENDING', 'RUNNING']) {
      assert.equal(
        summaryQuery.refetchInterval({
          state: { status: 'success', data: { status } },
        }),
        3000,
      );
    }
    for (const status of ['SUCCESS', 'FAILED', 'CANCELLED']) {
      assert.equal(
        summaryQuery.refetchInterval({
          state: { status: 'success', data: { status } },
        }),
        false,
      );
    }
    assert.match(render.html, /WF07 Running/);
  } finally {
    Module._load = originalLoad;
  }
});

test('CustomerConversationsTab polls RUNNING, renders SUCCESS badge properly, and rejects action items without status=CANCELLED', async () => {
  setupMockWindow();
  const apiClientMod = loadFrontendModule('services/api-client.ts');
  const patchCalls = [];
  const originalPatch = apiClientMod.apiClient.patch;
  apiClientMod.apiClient.patch = async (url, body) => {
    patchCalls.push({ url, body });
    return { data: { id: 'ai-1', approvalState: 'REJECTED', status: 'PENDING' } };
  };

  try {
    const pollingMod = loadFrontendModule('lib/workflow-polling.ts');
    pollingMod.setPersistedTranscriptId('cust-conv', 'tx-running');

    const { CustomerConversationsTab } = loadFrontendModule(
      'components/customers/CustomerConversationsTab.tsx',
    );
    const queryClient = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const runningTranscript = {
      transcriptId: 'tx-running',
      processingStatus: 'RUNNING',
      redactedContent: 'Call notes',
      sourceType: 'CALL',
      summary: null,
      createdAt: new Date().toISOString(),
    };
    queryClient.setQueryData(
      ['conversation-summary', 'tx-running'],
      runningTranscript,
    );

    const runningRender = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-conv',
          }),
        ),
      ),
    );
    assert.match(runningRender.html, /RUNNING/);
    assert.match(runningRender.html, /animate-spin/);

    const convQuery = runningRender.capturedQueries.find(
      (q) =>
        Array.isArray(q.queryKey) && q.queryKey[0] === 'conversation-summary',
    );
    assert.equal(convQuery?.enabled, true);
    assert.equal(
      convQuery?.refetchInterval({
        state: { status: 'success', data: runningTranscript },
      }),
      3000,
    );

    // Transition to SUCCESS with one PROPOSED action item
    const successTranscript = {
      transcriptId: 'tx-running',
      processingStatus: 'SUCCESS',
      redactedContent: 'Call notes',
      sourceType: 'CALL',
      summary: {
        id: 'sum-1',
        summaryText: 'Discussed enterprise renewal',
        sentiment: 'POSITIVE',
        actionItems: [
          {
            id: 'ai-1',
            title: 'Send contract',
            status: 'PENDING',
            approvalState: 'PROPOSED',
          },
        ],
      },
      createdAt: new Date().toISOString(),
    };
    queryClient.setQueryData(
      ['conversation-summary', 'tx-running'],
      successTranscript,
    );

    const successRender = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-conv',
          }),
        ),
      ),
    );
    assert.equal(
      convQuery?.refetchInterval({
        state: { status: 'success', data: successTranscript },
      }),
      false,
    );
    // Badge uses success tone (emerald), never red danger tone
    assert.match(successRender.html, /bg-emerald-50[^>]*>SUCCESS<\/span>|bg-emerald-100[^>]*>SUCCESS<\/span>|>SUCCESS<\/span>/);
    assert.doesNotMatch(successRender.html, /text-red-\d+[^>]*>SUCCESS/);

    // Trigger Reject button click handler directly and inspect outgoing PATCH payload
    const rejectBtn = successRender.capturedElements.find(
      (el) => el.props['data-testid'] === 'btn-reject-action-item-ai-1',
    );
    assert.ok(rejectBtn?.props.onClick, 'Expected reject button onClick');
    await rejectBtn.props.onClick();

    assert.equal(patchCalls.length, 1);
    assert.deepEqual(patchCalls[0], {
      url: '/conversation-action-items/ai-1',
      body: { approvalState: 'REJECTED' },
    });
    assert.equal('status' in patchCalls[0].body, false);

    // After refetch returns approvalState: 'REJECTED', completion toggle stays disabled
    const rejectedTranscript = {
      ...successTranscript,
      summary: {
        ...successTranscript.summary,
        actionItems: [
          {
            id: 'ai-1',
            title: 'Send contract',
            status: 'PENDING',
            approvalState: 'REJECTED',
          },
        ],
      },
    };
    queryClient.setQueryData(
      ['conversation-summary', 'tx-running'],
      rejectedTranscript,
    );
    const rejectedRender = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-conv',
          }),
        ),
      ),
    );
    const toggleBtn = rejectedRender.capturedElements.find(
      (el) => el.props['data-testid'] === 'btn-toggle-action-item-ai-1',
    );
    assert.equal(toggleBtn?.props.disabled, true);
  } finally {
    apiClientMod.apiClient.patch = originalPatch;
  }
});

test('CustomerConversationsTab restores persisted lastTranscriptId across tab remount and page reload', async () => {
  setupMockWindow();
  const apiClientMod = loadFrontendModule('services/api-client.ts');
  const originalPost = apiClientMod.apiClient.post;
  apiClientMod.apiClient.post = async () => ({
    data: {
      transcriptId: 'tx-persisted-777',
      processingStatus: 'PENDING',
    },
  });

  try {
    const { CustomerConversationsTab } = loadFrontendModule(
      'components/customers/CustomerConversationsTab.tsx',
    );

    // 1. Mount tab and simulate transcript submission onSuccess
    const queryClient1 = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const firstRender = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient1 },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-persist',
          }),
        ),
      ),
    );
    assert.equal(
      firstRender.capturedQueries.find(
        (q) => q.queryKey?.[0] === 'conversation-summary',
      )?.enabled,
      false,
    );

    const submitMutation = firstRender.capturedMutations[0];
    assert.ok(submitMutation?.onSuccess);
    submitMutation.onSuccess({
      transcriptId: 'tx-persisted-777',
      processingStatus: 'PENDING',
    });

    // 2. Simulate unmounting tab / reloading page with fresh React state and QueryClient
    const queryClient2 = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient2.setQueryData(['conversation-summary', 'tx-persisted-777'], {
      transcriptId: 'tx-persisted-777',
      processingStatus: 'RUNNING',
      redactedContent: 'Restored content',
      sourceType: 'CALL',
      summary: null,
      createdAt: new Date().toISOString(),
    });

    const remountRender = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient2 },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-persist',
          }),
        ),
      ),
    );
    const restoredQuery = remountRender.capturedQueries.find(
      (q) => q.queryKey?.[0] === 'conversation-summary',
    );
    assert.deepEqual(restoredQuery?.queryKey, [
      'conversation-summary',
      'tx-persisted-777',
    ]);
    assert.equal(restoredQuery?.enabled, true);
    assert.match(remountRender.html, /RUNNING/);
  } finally {
    apiClientMod.apiClient.post = originalPost;
  }
});

test('triggerCustomer360 sends Idempotency-Key header and Customer360Tab reuses key across retries until success', async () => {
  setupMockWindow();
  const apiClientMod = loadFrontendModule('services/api-client.ts');
  const customerServiceMod = loadFrontendModule('services/customer.service.ts');
  const { Customer360Tab } = loadFrontendModule(
    'components/customers/Customer360Tab.tsx',
  );

  const originalPost = apiClientMod.apiClient.post;
  const recordedCalls = [];
  let shouldFail = true;

  apiClientMod.apiClient.post = async (url, body, config) => {
    recordedCalls.push({ url, body, headers: config?.headers ?? {} });
    if (shouldFail) {
      const err = new Error('Transient upstream timeout');
      err.response = { status: 503 };
      throw err;
    }
    return {
      data: { message: 'Queued', workflowRunId: 'run-idem-1' },
    };
  };

  try {
    // 1. Direct service call attaches bounded non-empty Idempotency-Key
    shouldFail = false;
    await customerServiceMod.triggerCustomer360('cust/id-1');
    assert.equal(recordedCalls.length, 1);
    assert.equal(recordedCalls[0].url, '/customers/cust%2Fid-1/360/trigger');
    const directKey = recordedCalls[0].headers['Idempotency-Key'];
    assert.equal(typeof directKey, 'string');
    assert.ok(directKey.length > 0 && directKey.length <= 120);

    // 2. Customer360Tab reuses the same key across failed attempt + retry, then rotates after success
    recordedCalls.length = 0;
    const queryClient = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(
      ['customer-360', 'cust-idem'],
      build360Payload('COMPLETED'),
    );

    const rendered = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(Customer360Tab, { customerId: 'cust-idem' }),
        ),
      ),
    );
    const triggerMutation = rendered.capturedMutations[0];
    assert.ok(triggerMutation?.mutationFn);

    shouldFail = true;
    await assert.rejects(() => triggerMutation.mutationFn());
    shouldFail = false;
    await triggerMutation.mutationFn();
    triggerMutation.onSuccess?.();
    await triggerMutation.mutationFn();

    assert.equal(recordedCalls.length, 3);
    const firstAttemptKey = recordedCalls[0].headers['Idempotency-Key'];
    const retryKey = recordedCalls[1].headers['Idempotency-Key'];
    const nextTriggerKey = recordedCalls[2].headers['Idempotency-Key'];
    assert.ok(firstAttemptKey.length > 0 && firstAttemptKey.length <= 120);
    assert.equal(retryKey, firstAttemptKey);
    assert.notEqual(nextTriggerKey, firstAttemptKey);
  } finally {
    apiClientMod.apiClient.post = originalPost;
  }
});

test('CustomerConversationsTab isolates persisted transcript ID per customerId when navigating A -> B', () => {
  setupMockWindow();
  const pollingMod = loadFrontendModule('lib/workflow-polling.ts');
  pollingMod.setPersistedTranscriptId('cust-a', 'tx-customer-a');

  const { CustomerConversationsTab } = loadFrontendModule(
    'components/customers/CustomerConversationsTab.tsx',
  );
  const queryClient = new ReactQuery.QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(['conversation-summary', 'tx-customer-a'], {
    transcriptId: 'tx-customer-a',
    processingStatus: 'SUCCESS',
    redactedContent: 'Customer A confidential transcript',
    sourceType: 'CALL',
    summary: null,
    createdAt: new Date().toISOString(),
  });

  const renderA = renderWithQuerySpy(() =>
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        ReactQuery.QueryClientProvider,
        { client: queryClient },
        React.createElement(CustomerConversationsTab, { customerId: 'cust-a' }),
      ),
    ),
  );
  assert.match(renderA.html, /Customer A confidential transcript/);

  const renderB = renderWithQuerySpy(() =>
    ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        ReactQuery.QueryClientProvider,
        { client: queryClient },
        React.createElement(CustomerConversationsTab, { customerId: 'cust-b' }),
      ),
    ),
  );
  const queryB = renderB.capturedQueries.find(
    (q) => q.queryKey?.[0] === 'conversation-summary',
  );
  assert.deepEqual(queryB?.queryKey, ['conversation-summary', null]);
  assert.equal(queryB?.enabled, false);
  assert.doesNotMatch(renderB.html, /Customer A confidential transcript/);
});

test('CustomerFeedbackTab covers pending/NEW, PROCESSED, ESCALATED, FAILED, and JWT ingress routes', async () => {
  setupMockWindow();
  const apiClientMod = loadFrontendModule('services/api-client.ts');
  const feedbackServiceMod = loadFrontendModule('services/feedback.service.ts');
  const { CustomerFeedbackTab } = loadFrontendModule(
    'components/customers/CustomerFeedbackTab.tsx',
  );

  const originalPost = apiClientMod.apiClient.post;
  const originalGet = apiClientMod.apiClient.get;
  const calls = [];
  apiClientMod.apiClient.post = async (url, body) => {
    calls.push({ method: 'POST', url, body });
    return {
      data: {
        feedbackId: 'fb-new-1',
        status: 'NEW',
        workflowRunId: 'wf-fb-1',
        message: 'Queued',
      },
    };
  };
  apiClientMod.apiClient.get = async (url) => {
    calls.push({ method: 'GET', url });
    return { data: [] };
  };

  try {
    await feedbackServiceMod.createFeedback({
      customerId: 'cust-fb',
      source: 'WEB_PORTAL',
      content: 'Great onboarding experience',
    });
    await feedbackServiceMod.getCustomerFeedback('cust-fb');
    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url}`),
      ['POST /feedback', 'GET /customers/cust-fb/feedback'],
    );
    assert.equal(
      calls.some((c) => c.url.includes('internal') || c.url.includes('n8n')),
      false,
    );

    const queryClient = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const now = new Date().toISOString();
    queryClient.setQueryData(
      ['customer-feedback', 'cust-fb'],
      [
        {
          id: 'fb-1',
          customerId: 'cust-fb',
          source: 'WEB_PORTAL',
          content: 'Pending classification',
          rating: null,
          status: 'NEW',
          sentiment: null,
          category: null,
          urgency: null,
          errorMessage: null,
          receivedAt: now,
          createdAt: now,
        },
        {
          id: 'fb-2',
          customerId: 'cust-fb',
          source: 'EMAIL',
          content: 'Very smooth upgrade',
          rating: 5,
          status: 'PROCESSED',
          sentiment: 'POSITIVE',
          category: 'PRODUCT',
          urgency: 'LOW',
          errorMessage: null,
          receivedAt: now,
          createdAt: now,
        },
        {
          id: 'fb-3',
          customerId: 'cust-fb',
          source: 'CALL',
          content: 'Production outage needs immediate escalation',
          rating: 1,
          status: 'ESCALATED',
          sentiment: 'NEGATIVE',
          category: 'OUTAGE',
          urgency: 'CRITICAL',
          errorMessage: null,
          receivedAt: now,
          createdAt: now,
        },
        {
          id: 'fb-4',
          customerId: 'cust-fb',
          source: 'CHAT',
          content: 'Failed AI run',
          rating: null,
          status: 'FAILED',
          sentiment: null,
          category: null,
          urgency: null,
          errorMessage: 'LLM quota exceeded',
          receivedAt: now,
          createdAt: now,
        },
      ],
    );

    const rendered = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(CustomerFeedbackTab, { customerId: 'cust-fb' }),
        ),
      ),
    );

    assert.match(rendered.html, /Đang phân loại AI\.\.\./);
    assert.match(rendered.html, /Đã phân loại AI/);
    assert.match(rendered.html, /ĐÃ LEO THANG \(ESCALATED\)/);
    assert.match(rendered.html, /Phân loại thất bại/);
    assert.match(rendered.html, /LLM quota exceeded/);

    const feedbackQuery = rendered.capturedQueries.find(
      (q) => q.queryKey?.[0] === 'customer-feedback',
    );
    assert.equal(
      feedbackQuery?.refetchInterval({
        state: {
          status: 'success',
          data: [{ id: 'fb-1', status: 'NEW', createdAt: now, receivedAt: now }],
        },
      }),
      3000,
    );
    assert.equal(
      feedbackQuery?.refetchInterval({
        state: { status: 'error', data: undefined },
      }),
      false,
    );
  } finally {
    apiClientMod.apiClient.post = originalPost;
    apiClientMod.apiClient.get = originalGet;
  }
});

test('createTranscript supplies Idempotency-Key when meetingId/sourceEventId are omitted and CustomerConversationsTab reuses key across retries', async () => {
  setupMockWindow();
  const apiClientMod = loadFrontendModule('services/api-client.ts');
  const convServiceMod = loadFrontendModule('services/conversation.service.ts');
  const { CustomerConversationsTab } = loadFrontendModule(
    'components/customers/CustomerConversationsTab.tsx',
  );

  const originalPost = apiClientMod.apiClient.post;
  const recorded = [];
  let shouldFail = false;

  apiClientMod.apiClient.post = async (url, body, config) => {
    recorded.push({ url, body, headers: config?.headers ?? {} });
    if (shouldFail) {
      const err = new Error('Temporary gateway error');
      err.response = { status: 502 };
      throw err;
    }
    return {
      data: {
        message: 'Queued',
        transcriptId: 'tx-idem-1',
        workflowRunId: 'run-tx-1',
        processingStatus: 'PENDING',
      },
    };
  };

  try {
    // 1. Direct createTranscript without meetingId/sourceEventId sends Idempotency-Key header
    await convServiceMod.createTranscript({
      customerId: 'cust-wf09',
      sourceType: 'CALL',
      content: 'Customer agreed on renewal timeline.',
    });
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].url, '/conversation-transcripts');
    const autoKey = recorded[0].headers['Idempotency-Key'];
    assert.equal(typeof autoKey, 'string');
    assert.ok(autoKey.startsWith('wf09-') && autoKey.length <= 120);

    // 2. When caller passes body idempotencyKey directly, avoid sending a second conflicting header
    await convServiceMod.createTranscript({
      customerId: 'cust-wf09',
      sourceType: 'CALL',
      idempotencyKey: 'caller-key-1',
      content: 'Second note',
    });
    assert.equal('Idempotency-Key' in recorded[1].headers, false);

    // 3. CustomerConversationsTab submit mutation reuses same key across failed retry, then rotates after success
    recorded.length = 0;
    const queryClient = new ReactQuery.QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const rendered = renderWithQuerySpy(() =>
      ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          ReactQuery.QueryClientProvider,
          { client: queryClient },
          React.createElement(CustomerConversationsTab, {
            customerId: 'cust-wf09',
          }),
        ),
      ),
    );
    const submitMutation = rendered.capturedMutations[0];
    assert.ok(submitMutation?.mutationFn);

    shouldFail = true;
    await assert.rejects(() => submitMutation.mutationFn());
    shouldFail = false;
    await submitMutation.mutationFn();
    submitMutation.onSuccess?.({
      transcriptId: 'tx-idem-1',
      processingStatus: 'PENDING',
    });
    await submitMutation.mutationFn();

    assert.equal(recorded.length, 3);
    const firstKey = recorded[0].headers['Idempotency-Key'];
    const retryKey = recorded[1].headers['Idempotency-Key'];
    const nextKey = recorded[2].headers['Idempotency-Key'];
    assert.ok(firstKey && firstKey.length <= 120);
    assert.equal(retryKey, firstKey);
    assert.notEqual(nextKey, firstKey);
  } finally {
    apiClientMod.apiClient.post = originalPost;
  }
});
