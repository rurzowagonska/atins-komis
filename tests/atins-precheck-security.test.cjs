'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { Script } = require('node:vm');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/validate-submission.yml'), 'utf8');
const sha = '0123456789abcdef0123456789abcdef01234567';
const login = 'synthetic-learner';
const repository = 'synthetic-owner/synthetic-project';
const branch = 'submission/main';
const pat = 'SYNTHETIC_READ_TOKEN_NOT_A_CREDENTIAL';
const reportMarker = 'SYNTHETIC_PRIVATE_REPORT_MUST_NOT_BE_PUBLISHED';
const testIssue = 17;

function block(key, indent) {
  const lines = workflow.split(/\r?\n/);
  const first = lines.indexOf(' '.repeat(indent) + key + ': |');
  assert.notEqual(first, -1, 'Workflow must contain ' + key + ' block');
  const body = [];
  for (const line of lines.slice(first + 1)) {
    if (line.trim() && !line.startsWith(' '.repeat(indent + 2))) break;
    body.push(line.slice(indent + 2));
  }
  return body.join('\n');
}

const evaluate = new Script('(async function () {\n' + block('script', 10) + '\n})()');
const runPowerShell = block('run', 8);
const publicRepo = { full_name: 'Synthetic-Owner/Synthetic-Project', private: false, visibility: 'public' };
const privateRepo = { full_name: repository, private: true, visibility: 'private' };

async function validate({
  milestone = 'M1',
  author = login,
  repo = repository,
  selectedBranch = branch,
  members = [login],
  tbMembers = members,
  cloudMembers = members,
  mappings = {},
  metadata = publicRepo,
  event = 'issue_comment',
  token = pat,
  accessDeclaration = 'TAK',
  respond,
  commentError
} = {}) {
  const requests = [], comments = [], diagnostics = [], masked = [], outputs = {};
  const summary = { addHeading: append, addRaw: append, write: async () => {} };
  function append(value) {
    diagnostics.push(value);
    return summary;
  }
  const submissions = [{
    id: 230,
    user: { login: author },
    body: milestone + ' - oddane do weryfikacji\nRepo/branch: ' +
      repo + ' - ' + selectedBranch +
      (accessDeclaration === null ? '' : '\nDostep dla prowadzacego: ' + accessDeclaration),
    created_at: '2022-10-01T12:00:00Z',
    updated_at: '2026-11-25T15:00:00Z'
  }];
  const prior = JSON.stringify(submissions);
  const payload = event === 'issue_comment'
    ? { issue: { number: testIssue, title: milestone + ' - Syntetyczny' }, comment: submissions[0] }
    : { inputs: { student_login: author, repository: repo, branch: selectedBranch, milestone } };
  let clientReads = 0;
  const github = { rest: {
    get repos() {
      clientReads += 1;
      throw new Error('The implicitly authenticated GitHub client must never read repositories');
    },
    issues: {
      async createComment(value) {
        if (commentError) throw new Error(commentError);
        comments.push(value);
      },
      updateComment() { assert.fail('Historical comments are immutable'); },
      deleteComment() { assert.fail('Historical comments are immutable'); }
    }
  } };
  const core = {
    info: append,
    notice: append,
    warning: append,
    setSecret: value => masked.push(value),
    setOutput: (name, value) => { outputs[name] = value; },
    summary
  };
  const fsStub = { readFileSync: () => JSON.stringify({ students: members, TB: tbMembers, CHMURA: cloudMembers, repositories: mappings }) };
  let errorMessage;
  try {
    await evaluate.runInNewContext({
      context: { eventName: event, repo: { owner: 'test-org', repo: 'test-central' }, payload, runId: 42 },
      github, core,
      process: { env: { GITHUB_WORKSPACE: root, PRECHECK_READ_TOKEN: token } },
      require: name => {
        if (name === 'node:fs') return fsStub;
        assert.equal(name, 'node:path');
        return path;
      },
      fetch: async (url, request) => {
        requests.push({ url, ...request });
        if (respond) return respond(url, request);
        return { ok: true, json: async () => url.includes('/branches/')
          ? { commit: { sha } } : metadata };
      }
    });
  } catch (error) {
    errorMessage = error.message;
  }
  assert.equal(clientReads, 0);
  assert.equal(JSON.stringify(submissions), prior);
  for (const request of requests) {
    assert.equal(new URL(request.url).origin, 'https://api.github.com');
    assert.equal(request.method, 'GET');
    assert.equal(request.redirect, 'error');
  }
  return { requests, comments, diagnostics: diagnostics.join('\n'), masked, outputs, errorMessage };
}

function noAuth(result) {
  for (const request of result.requests) {
    assert.ok(!Object.keys(request.headers).some(header => header.toLowerCase() === 'authorization'));
  }
  assert.ok(!result.masked.includes(pat));
}

for (const milestone of ['M1', 'M2']) {
  test(milestone + ' parses historical declaration and preserves public READY_FOR_REVIEW', async () => {
    const result = await validate({ milestone });
    assert.equal(result.errorMessage, undefined);
    assert.equal(result.requests.length, 2);
    noAuth(result);
    assert.equal(result.comments.length, 1);
    const expected = [
      '@' + login + ' \u2705 zg\u0142oszenie **' + milestone + '** jest technicznie dost\u0119pne do weryfikacji.',
      '',
      'Repo: ' + '\x60' + repository + '\x60',
      'Branch: ' + '\x60' + branch + '\x60',
      'HEAD: \x60' + sha.slice(0, 7) + '\x60',
      'Widoczno\u015B\u0107 repo: \x60public\x60',
      '',
      'Status techniczny: \x60READY_FOR_REVIEW\x60',
      '',
      'To potwierdza dost\u0119pno\u015B\u0107 artefaktu. Nie jest to jeszcze ocena jako\u015Bci ani kompletno\u015Bci zg\u0142oszenia.',
      '',
      '<!-- ATINS-READY-FOR-REVIEW student=' + login + ' milestone=' + milestone +
        ' repo=' + repository + ' branch=' + branch + ' head=' + sha.slice(0, 7) +
        ' submissionIssue=' + testIssue + ' -->'
    ].join('\n');
    assert.equal(result.comments[0].body, expected);
    assert.equal(result.outputs.precheck_profile, undefined);
    for (const value of [login, repository, branch, sha, pat]) {
      assert.ok(!result.diagnostics.includes(value));
    }
  });
}

for (const [name, options] of [
  ['unrostered public submission', { members: [] }],
  ['unrostered manual submission with mapping', { event: 'workflow_dispatch', members: [], mappings: { [login]: repository } }],
  ['mismatched mapping for a public repository', { mappings: { [login]: 'synthetic-owner/another-project' } }],
  ['malformed mapping', { mappings: { [login]: 'synthetic-owner' } }],
  ['duplicate keys after normalization', { mappings: { [login]: repository, [login.toUpperCase()]: repository } }],
  ['invalid repository owner', { repo: 'synthetic_owner/synthetic-project' }],
  ['invalid dot repository', { repo: 'synthetic-owner/..' }],
  ['invalid branch', { selectedBranch: 'nested/../main' }],
  ['TB without mapping', { milestone: 'TB' }],
  ['ZPWC with mismatching mapping', { milestone: 'ZPWC', mappings: { [login]: 'synthetic-owner/other' } }],
  ['TB without a dedicated read token', { milestone: 'TB', mappings: { [login]: repository }, token: '' }]
]) {
  test(name + ' is blocked before any repository request', async () => {
    const result = await validate(options);
    assert.equal(result.errorMessage, undefined);
    assert.equal(result.requests.length, 0);
    noAuth(result);
    assert.equal(result.outputs.precheck_profile, undefined);
    for (const comment of result.comments) assert.ok(!comment.body.includes('READY_FOR_REVIEW'));
  });
}

for (const status of [301, 401, 403, 404, 429, 500]) {
  test('public HTTP ' + status + ' stops without authentication or retry', async () => {
    const result = await validate({ respond: async () => ({ ok: false, status }) });
    assert.equal(result.errorMessage, undefined);
    assert.equal(result.requests.length, 1);
    noAuth(result);
    assert.match(result.comments[0].body, /MANUAL_REVIEW_REQUIRED/);
  });
}

for (const [name, metadata] of [
  ['mismatched canonical name', { ...publicRepo, full_name: 'synthetic-owner/other' }],
  ['missing canonical name', { ...publicRepo, full_name: '' }],
  ['private repository', privateRepo],
  ['internal repository', { ...publicRepo, visibility: 'internal' }],
  ['unknown visibility', { ...publicRepo, visibility: null }]
]) {
  test('public path rejects ' + name + ' before branch read', async () => {
    const result = await validate({ metadata });
    assert.equal(result.requests.length, 1);
    noAuth(result);
    assert.match(result.comments[0].body, /MANUAL_REVIEW_REQUIRED/);
  });
}

test('authenticated redirect stops after one approved request with no branch lookup', async () => {
  const result = await validate({
    milestone: 'TB',
    mappings: { [login]: repository },
    respond: async () => { throw new Error('Synthetic redirect details ' + pat); }
  });
  assert.equal(result.requests.length, 1);
  assert.equal(result.requests[0].headers.Authorization, 'Bearer ' + pat);
  assert.equal(result.errorMessage, 'Repository validation request failed.');
  assert.equal(result.outputs.precheck_profile, undefined);
  assert.deepEqual(result.comments, []);
});

test('private mapped submission limits checkout grant and suppresses identifying diagnostics', async () => {
  const result = await validate({
    milestone: 'ZPWC',
    mappings: { [login.toUpperCase()]: repository.toUpperCase() },
    metadata: privateRepo
  });
  assert.equal(result.errorMessage, undefined);
  assert.equal(result.requests.length, 2);
  for (const request of result.requests) assert.equal(request.headers.Authorization, 'Bearer ' + pat);
  assert.equal(result.outputs.precheck_profile, 'ZPWC');
  assert.equal(result.outputs.repository, repository);
  assert.equal(result.outputs.head_sha, sha);
  assert.deepEqual(result.masked, [pat, repository, repository.split('/')[1], sha]);
  assert.match(result.comments[0].body, /MANUAL_REVIEW_REQUIRED/);
  assert.doesNotMatch(result.comments[0].body, /READY_FOR_REVIEW/);
  for (const value of [login, repository, branch, sha, sha.slice(0, 7), pat]) {
    assert.ok(!result.comments[0].body.includes(value));
    assert.ok(!result.diagnostics.includes(value));
  }
});

test('unexpected branch data grants no checkout or ready confirmation', async () => {
  const result = await validate({
    milestone: 'TB',
    mappings: { [login]: repository },
    respond: async url => ({
      ok: true,
      json: async () => url.includes('/branches/') ? { commit: { sha: 'abcdef0' } } : publicRepo
    })
  });
  assert.equal(result.requests.length, 2);
  assert.equal(result.outputs.precheck_profile, undefined);
  assert.match(result.comments[0].body, /MANUAL_REVIEW_REQUIRED/);
});

test('manual mode prints no response and submits no comment', async () => {
  const result = await validate({ event: 'workflow_dispatch' });
  noAuth(result);
  assert.equal(result.requests.length, 2);
  assert.deepEqual(result.comments, []);
  assert.match(result.diagnostics, /READY_FOR_REVIEW/);
  assert.ok(!result.diagnostics.includes(repository));
  assert.ok(!result.diagnostics.includes(login));
});

test('API and comment failures replace injected details with fixed diagnostics', async () => {
  const payload = [pat, login, repository, branch].join(' ');
  const network = await validate({ respond: async () => { throw new Error(payload); } });
  noAuth(network);
  assert.equal(network.requests.length, 1);
  assert.equal(network.errorMessage, 'Repository validation request failed.');
  const publish = await validate({ commentError: payload });
  assert.equal(publish.errorMessage, 'Validation comment could not be published.');
  for (const result of [network, publish]) {
    for (const value of [pat, login, repository, branch]) {
      assert.ok(!(result.errorMessage + result.diagnostics).includes(value));
    }
  }
});

test('workflow checks out without persisting auth and allows only encrypted report publication and no npm command', () => {
  const checkouts = [...workflow.matchAll(/^        uses: actions\/checkout@v4\r?\n((?:^          .*(?:\r?\n))+|^        with:\r?\n(?:^          .*(?:\r?\n))+)/gm)];
  assert.equal(checkouts.length, 2);
  assert.equal([...workflow.matchAll(/^[ ]+persist-credentials: false\r?$/gm)].length, 2);
  assert.ok(checkouts.every(match => match[0].includes('persist-credentials: false')));
  assert.match(workflow, /submodules: false/);
  assert.match(workflow, /lfs: false/);
  assert.doesNotMatch(workflow, /\bnpm\s+(?:install|ci|run)\b|ATINS-PRECHECK-V2|ATINS_VALIDATOR_TOKEN/);
  const commentCalls = [...workflow.matchAll(/\bgithub\.rest\.issues\.(\w+)\(/g)].map(match => match[1]);
  assert.deepEqual(commentCalls, ['createComment']);
  assert.equal([...workflow.matchAll(/\breadFileSync\(/g)].length, 1, 'Only the trusted roster may be read by the publisher');
});

const tools = [
  'ATINS-Prepare-TB.ps1', 'ATINS-Prepare-ZPWC.ps1',
  'review-ai-sdk-safe.ps1', 'review-tb-safe.ps1', 'review-zpwc-safe.ps1', 'review-zpwc-runtime-safe.ps1',
  'atins-report-presentation.ps1'
];
const shell = process.env.ATINS_HOTFIX_POWERSHELL ||
  (spawnSync('pwsh', ['-NoProfile', '-Command', 'exit 0']).status === 0 ? 'pwsh' : 'powershell');

function powershell(source, cwd, env = {}) {
  const command = Buffer.from(source, 'utf16le').toString('base64');
  return spawnSync(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
    cwd, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 30000
  });
}

test('PowerShell parser accepts the workflow block and all invoked scripts', () => {
  const command = [
    "$ErrorActionPreference = 'Stop'",
    '$tokens = $null; $problems = $null',
    ...[...tools, 'ATINS-Get-PrecheckReport.ps1'].map(file => "[void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location) 'tools/" +
      file + "'), [ref]$tokens, [ref]$problems); if ($problems) { throw 'PowerShell parse failed' }"),
    '[void][scriptblock]::Create($env:ATINS_HOTFIX_RUN)'
  ].join('\n');
  const result = powershell(command, root, { ATINS_HOTFIX_RUN: runPowerShell });
  assert.equal(result.status, 0, (result.error || result.stderr || '').toString());
});

test('synthetic TB/ZPWC skip npm and reject stored checkout credentials', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'atins-security-synthetic-'));
  const fakeRepo = path.join(workspace, 'student-repo');
  const fakeTools = path.join(workspace, 'tools');
  const bin = path.join(workspace, 'bin');
  const npmMarker = path.join(workspace, 'unexpected-npm-invocation');
  function git(...args) {
    const result = spawnSync('git', ['-c', 'core.hooksPath=' + bin, '-C', fakeRepo, ...args], {
      encoding: 'utf8', timeout: 10000
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  try {
    fs.mkdirSync(fakeRepo);
    fs.mkdirSync(fakeTools);
    fs.mkdirSync(bin);
    for (const file of tools) fs.copyFileSync(path.join(root, 'tools', file), path.join(fakeTools, file));
    fs.writeFileSync(path.join(bin, 'npm.cmd'), '@echo called>"%ATINS_HOTFIX_NPM_MARKER%"\r\n@exit /b 97\r\n');
    fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/sh\nprintf called > "$ATINS_HOTFIX_NPM_MARKER"\nexit 97\n', { mode: 0o700 });
    fs.writeFileSync(path.join(fakeRepo, 'package.json'), JSON.stringify({
      dependencies: { ai: '0.0.0-synthetic', '@ai-sdk/synthetic': '0.0.0-synthetic' },
      scripts: { 'check:syntax': 'exit 97', typecheck: 'exit 97' }, description: reportMarker
    }));
    fs.writeFileSync(path.join(fakeRepo, 'ai-fixture.js'), [
      'throw new Error("Static fixture must never be executed");',
      'try { generateText({ timeout: 50, maxRetries: 1 }); } catch { fallback(); }'
    ].join('\n'));
    git('init', '-q');
    if (process.platform !== 'win32') fs.symlinkSync('package.json', path.join(fakeRepo, 'fixture-link'));
    git('add', '--', 'package.json', 'ai-fixture.js');
    git('-c', 'user.name=Synthetic Test', '-c', 'user.email=fixture@example.invalid',
      '-c', 'commit.gpgsign=false', 'commit', '-qm', 'Synthetic fixture');
    const outputEnvironment = {
      GITHUB_WORKSPACE: workspace,
      EXPECTED_HEAD: git('rev-parse', 'HEAD'),
      ATINS_HOTFIX_RUN: runPowerShell,
      ATINS_HOTFIX_NPM_MARKER: npmMarker,
      PATH: bin + path.delimiter + process.env.PATH
    };
    const run = (profile, aiSdk = "false") => powershell('& ([scriptblock]::Create($env:ATINS_HOTFIX_RUN))', workspace,
      { ...outputEnvironment, PRECHECK_PROFILE: profile, AI_SDK_REVIEW: aiSdk });
    for (const [profile, reportName] of [
      ['TB', '_ATINS_PRECHECK_TB.txt'], ['ZPWC', '_ATINS_PRECHECK_ZPWC_COMBINED.txt']
    ]) {
      fs.rmSync(path.join(workspace, 'reports'), { recursive: true, force: true });
      const result = run(profile);
      assert.equal(result.status, 0, (result.stdout || '') + (result.stderr || ''));
      assert.equal(result.stdout.trim(), 'STATIC_PRECHECK_COMPLETED');
      assert.equal(result.stderr, '');
      const report = path.join(workspace, 'reports', 'student-repo', reportName);
      const original = fs.readFileSync(report, 'utf8');
      assert.match(original, /STATIC_ONLY; NOT_VERIFIED/);
      if (profile === 'ZPWC') {
        assert.match(original, /Przy braku BaseUrl nie przeprowadzono weryfikacji działania wdrożenia/);
      }
      fs.writeFileSync(report, original + '\n' + reportMarker);
      assert.ok(!result.stdout.includes(reportMarker));
      assert.ok(!fs.existsSync(npmMarker));
    }

    for (const [profile, reportName] of [
      ['TB', '_ATINS_PRECHECK_TB.txt'],
      ['ZPWC', '_ATINS_PRECHECK_ZPWC_COMBINED.txt']
    ]) {
      const report = path.join(workspace, 'reports', 'student-repo', reportName);

      for (const enabled of ['false', 'true']) {
        fs.rmSync(path.join(workspace, 'reports'), { recursive: true, force: true });
        const result = run(profile, enabled);
        assert.equal(result.status, 0, result.stdout + result.stderr);
        assert.equal(result.stdout.trim(), 'STATIC_PRECHECK_COMPLETED');
        assert.equal(result.stderr, '');
        const text = fs.readFileSync(report, 'utf8');
        const renderedReports = [text];
        if (profile === 'ZPWC') {
          for (const name of ['_ATINS_PRECHECK_ZPWC.txt', '_ATINS_RUNTIME_REVIEW_ZPWC.txt']) {
            renderedReports.push(fs.readFileSync(path.join(path.dirname(report), name), 'utf8'));
          }
        }
        for (const rendered of renderedReports) {
          const notice = /^=== Raport automatycznej kontroli technicznej\. Wymaga weryfikacji przez prowadzącego\. ===\r?$/gm;
          assert.equal([...rendered.matchAll(notice)].length, 1);
          assert.match(rendered.split(/\r?\n/)[1], notice);
          assert.equal([...rendered.matchAll(/^Objaśnienia statusów i kodów dowodów\r?$/gm)].length, 1);
          assert.match(rendered, /^PASS: \d+ \| WARN: \d+ \| FAIL: \d+ \| INFO: \d+\r?$/m);
        }
        const extraStatuses = text.match(/^NOT_(?:VERIFIED|APPLICABLE): \d+\r?$/gm) || [];
        assert.deepEqual(extraStatuses.map(line => line.trimEnd()), enabled === 'false' ? [] :
          profile === 'TB' ? ['NOT_VERIFIED: 2', 'NOT_APPLICABLE: 1'] : ['NOT_VERIFIED: 3']);
        assert.match(text, /Brak wykrytego wskaźnika nie potwierdza braku implementacji\./);
        assert.doesNotMatch(text, /\uFFFD/);
        for (const letter of 'ąćęłńóśźż') {
          assert.ok(text.includes(letter), profile + ' report is missing Polish letter ' + letter);
        }
        assert.equal(/AI SDK profile/.test(text), enabled === 'true');
        if (enabled === 'true') {
          assert.match(text, new RegExp('AI SDK profile\\s+INFO\\s+' + profile));
          assert.match(text, /AI SDK\s+PASS\s+Zadeklarowano zależność ai w package\.json\s+STATIC_VERIFIED/);
          for (const area of ['AI provider', 'AI invocation', 'Timeout', 'Retry', 'Fallback', 'Error handling']) {
            assert.match(text, new RegExp(area + '\\s+INFO\\s+[^\\r\\n]+\\s+STATIC_HEURISTIC'));
          }
          const scope = profile === 'TB' ? 'NOT_APPLICABLE' : 'NOT_VERIFIED';
          assert.match(text, new RegExp('AI SDK scope\\s+' + scope));
          assert.match(text, /HTTP runtime\s+NOT_VERIFIED/);
          assert.match(text, /External AI runtime\s+NOT_VERIFIED/);
        }
        assert.ok(!fs.existsSync(npmMarker));
      }
    }

    // Existing reports must prevent reuse of stale output.
    const stale = run('TB');
    assert.equal(stale.status, 1);
    assert.equal(stale.stdout.trim(), 'STATIC_PRECHECK_FAILED');
    assert.ok(!stale.stdout.includes(reportMarker));
    assert.ok(!fs.existsSync(npmMarker));

    // Remove synthetic reports so the credential test is independent.
    fs.rmSync(path.join(workspace, 'reports'), { recursive: true, force: true });

    git('config', '--local', 'http.https://github.com/.extraheader', pat);
    const refused = run('TB');
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout.trim(), 'STATIC_PRECHECK_FAILED');
    assert.ok(!refused.stderr.includes(pat));
    assert.ok(!fs.existsSync(npmMarker));
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});



test('TB member outside general roster is authorized', async () => {
  const result = await validate({
    milestone: 'TB',
    members: [],
    tbMembers: [login],
    cloudMembers: [],
    mappings: { [login]: repository }
  });
  assert.equal(result.errorMessage, undefined);
  assert.equal(result.requests.length, 2);
  assert.equal(result.outputs.precheck_profile, 'TB');
});

test('CHMURA member outside general roster is authorized for ZPWC', async () => {
  const result = await validate({
    milestone: 'ZPWC',
    members: [],
    tbMembers: [],
    cloudMembers: [login],
    mappings: { [login]: repository }
  });
  assert.equal(result.errorMessage, undefined);
  assert.equal(result.requests.length, 2);
  assert.equal(result.outputs.precheck_profile, 'ZPWC');
});

for (const [profile, lists] of [
  ['TB', { members: [login], tbMembers: [], cloudMembers: [login] }],
  ['ZPWC', { members: [login], tbMembers: [login], cloudMembers: [] }],
  ['M1', { members: [], tbMembers: [login], cloudMembers: [login] }],
  ['M2', { members: [], tbMembers: [login], cloudMembers: [login] }]
]) {
  test(profile + ' rejects membership in unrelated courses', async () => {
    const result = await validate({
      milestone: profile,
      ...lists,
      mappings: { [login]: repository }
    });
    assert.equal(result.errorMessage, undefined);
    assert.equal(result.requests.length, 0);
    assert.deepEqual(result.comments, []);
    assert.equal(result.outputs.precheck_profile, undefined);
    noAuth(result);
  });

  for (const [label, accessDeclaration] of [['missing', null], ['negative', 'NIE']]) {
    test(profile + ' does not respond to a ' + label + ' declaration outside its roster', async () => {
      const result = await validate({
        milestone: profile,
        ...lists,
        mappings: { [login]: repository },
        accessDeclaration
      });
      assert.equal(result.errorMessage, undefined);
      assert.equal(result.comments.length, 0);
      assert.equal(result.requests.length, 0);
      assert.deepEqual(result.outputs, {});
      assert.deepEqual(result.masked, []);
      assert.equal(result.diagnostics, 'Submission outside authorized roster; skipped.');
    });
  }
}

for (const milestone of ['M1', 'M2']) {
  for (const [label, accessDeclaration, message, notice] of [
    ['missing', null, /Brakuje deklaracji dost/, 'Submission: access declaration missing.'],
    ['negative', 'NIE', /W komentarzu wskazano: .*NIE/, 'Submission: instructor access declared as NO.']
  ]) {
    test(milestone + ' preserves the historical response to a ' + label + ' declaration for members', async () => {
      const result = await validate({ milestone, accessDeclaration });
      assert.equal(result.errorMessage, undefined);
      assert.equal(result.requests.length, 0);
      assert.deepEqual(result.outputs, {});
      assert.deepEqual(result.masked, []);
      assert.equal(result.comments.length, 1);
      assert.equal(result.comments[0].issue_number, testIssue);
      assert.ok(result.comments[0].body.startsWith('@' + login + ' zg\u0142oszenie **' + milestone + '**'));
      assert.match(result.comments[0].body, message);
      assert.ok(result.comments[0].body.endsWith('<!-- ATINS-SUBMISSION-VALIDATION-230 -->'));
      assert.equal(result.diagnostics, notice);
    });
  }
}

for (const mode of ['120000', '160000']) {
  test('rejects tracked Git tree entry ' + mode, () => {

    const workspace = fs.mkdtempSync(
      path.join(os.tmpdir(), 'atins-isolation-test-')
    );

    const repo = path.join(workspace, 'student-repo');
    const hooks = path.join(workspace, 'empty-hooks');

    function git(...args) {
      const result = spawnSync(
        'git',
        ['-c', 'core.hooksPath=' + hooks,
         '-C', repo, ...args],
        { encoding: 'utf8', timeout: 10000 }
      );

      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    }

    try {
      fs.mkdirSync(repo);
      fs.mkdirSync(hooks);

      git('init', '-q');

      fs.writeFileSync(
        path.join(repo, 'package.json'),
        JSON.stringify({ name: 'synthetic-fixture' })
      );

      git('add', '--', 'package.json');

      git(
        '-c', 'user.name=Synthetic Test',
        '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false',
        'commit', '-qm', 'Synthetic base'
      );

      const baseSha = git('rev-parse', 'HEAD');

      let objectSha;

      if (mode === '120000') {
        fs.writeFileSync(
          path.join(repo, 'link-target.txt'),
          'package.json'
        );

        objectSha = git(
          'hash-object', '-w', 'link-target.txt'
        );
      } else {
        objectSha = baseSha;
      }

      git(
        'update-index', '--add', '--cacheinfo',
        mode + ',' + objectSha + ',synthetic-entry'
      );

      git(
        '-c', 'user.name=Synthetic Test',
        '-c', 'user.email=fixture@example.invalid',
        '-c', 'commit.gpgsign=false',
        'commit', '-qm', 'Unsupported tree entry'
      );

      const tree = git('ls-tree', '-r', 'HEAD');

      assert.ok(
        tree.split(/\r?\n/).some(
          line => line.startsWith(mode + ' ')
        )
      );

      for (const profile of ['TB', 'ZPWC']) {

        const result = powershell(
          '& ([scriptblock]::Create($env:ATINS_HOTFIX_RUN))',
          workspace,
          {
            GITHUB_WORKSPACE: workspace,
            EXPECTED_HEAD: git('rev-parse', 'HEAD'),
            ATINS_HOTFIX_RUN: runPowerShell,
            PRECHECK_PROFILE: profile
          }
        );

        assert.equal(result.status, 1);
        assert.equal(
          result.stdout.trim(),
          'STATIC_PRECHECK_FAILED'
        );

        assert.equal(result.stderr, '');
        assert.ok(
          !fs.existsSync(path.join(workspace, 'reports'))
        );
      }

    } finally {
      fs.rmSync(workspace, {
        recursive: true,
        force: true
      });
    }
  });
}

test('only the pinned encrypted CMS report may be uploaded', () => {
  const uploads = [...workflow.matchAll(/uses:\s*actions\/upload-artifact@/g)];
  assert.equal(uploads.length, 1);

  const upload = workflow.split(
    '- name: Upload encrypted precheck report'
  )[1];

  assert.ok(upload);
  assert.match(upload, /uses: actions\/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02/);
  assert.match(upload, /if: success\(\) && steps\.validate\.outputs\.precheck_profile != ''/);
  assert.match(upload, /path: \$\{\{ runner\.temp \}\}\/atins-precheck-report\.cms\r?$/m);
  assert.match(upload, /if-no-files-found: error/);
  assert.match(upload, /retention-days: 7/);
  assert.equal([...upload.matchAll(/^\s+path:/gm)].length, 1);
  assert.doesNotMatch(upload, /\.txt|student-repo|\/reports\//);

  const encrypt = workflow.indexOf('Encrypt authorized precheck report');
  const publish = workflow.indexOf('Upload encrypted precheck report');

  assert.ok(encrypt >= 0 && publish > encrypt);
  assert.match(workflow, /Protect-CmsMessage/);
  assert.match(workflow, /CERTIFICATE_INTEGRITY_FAILED/);
});
