import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from './auth-routes';
import { MAX_PROJECT_FILE_BYTES, PROJECT_REFERENCE_DIR } from './project-file-routes';
import { createTestContext, signIn, type TestContext } from './test-support';

const PROJECT = { name: 'todo-app', description: 'A todo list', mode: 'guided' } as const;

async function signedIn(): Promise<{ context: TestContext; session: string; projectId: string }> {
  const context = createTestContext();
  const session = await signIn(context);
  const created = await context.projects.create(PROJECT);
  if (!created.ok) throw new Error('create failed');
  return { context, session, projectId: created.value.id };
}

async function uploadRequest(
  context: TestContext,
  session: string,
  projectId: string,
  file: File | null,
): Promise<Response> {
  const form = new FormData();
  if (file !== null) form.append('file', file);
  return await context.app.request(`/api/projects/${projectId}/files`, {
    method: 'POST',
    headers: { cookie: `${SESSION_COOKIE}=${session}` },
    body: form,
  });
}

describe('POST /api/projects/:id/files', () => {
  it('rejects an unauthenticated request', async () => {
    const { app } = createTestContext();

    const res = await app.request('/api/projects/missing/files', { method: 'POST' });

    expect(res.status).toBe(401);
  });

  it('commits an uploaded text file under docs/reference', async () => {
    const { context, session, projectId } = await signedIn();

    const res = await uploadRequest(
      context,
      session,
      projectId,
      new File(['# Notes\n'], 'notes.md', { type: 'text/markdown' }),
    );

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      status: 'created',
      file: {
        name: 'notes.md',
        path: `${PROJECT_REFERENCE_DIR}/notes.md`,
        size: 8,
      },
    });
    const files = context.contents.files('acme/todo-app');
    expect(files).toEqual([{ path: 'docs/reference/notes.md', content: '# Notes\n' }]);
    const write = context.contents.calls.find((call) => call.operation === 'write-file');
    expect(write?.input?.message).toContain('notes.md');
    expect(write?.input?.message).toContain('[skip ci]');
  });

  it('preserves binary bytes exactly', async () => {
    const { context, session, projectId } = await signedIn();
    const bytes = new Uint8Array([0, 1, 2, 255, 128, 10, 13]);
    const file = new File([bytes], 'diagram.bin', { type: 'application/octet-stream' });

    const res = await uploadRequest(context, session, projectId, file);

    expect(res.status).toBe(201);
    expect(
      context.contents
        .fileBytes('acme/todo-app', 'docs/reference/diagram.bin')
        ?.equals(Buffer.from(bytes)),
    ).toBe(true);
  });

  it('reports an unchanged file when the bytes already match', async () => {
    const { context, session, projectId } = await signedIn();
    const first = await uploadRequest(context, session, projectId, new File(['same'], 'notes.txt'));
    const second = await uploadRequest(
      context,
      session,
      projectId,
      new File(['same'], 'notes.txt'),
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toMatchObject({ status: 'unchanged' });
    expect(context.contents.commits('acme/todo-app')).toBe(1);
  });

  it('updates an existing file with the same name', async () => {
    const { context, session, projectId } = await signedIn();
    await uploadRequest(context, session, projectId, new File(['old'], 'notes.txt'));

    const res = await uploadRequest(context, session, projectId, new File(['new'], 'notes.txt'));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ status: 'updated' });
    expect(context.contents.files('acme/todo-app')).toEqual([
      { path: 'docs/reference/notes.txt', content: 'new' },
    ]);
  });

  it.each(['../escape.txt', 'nested/notes.txt', 'nested\\notes.txt', '.', '..'])(
    'rejects unsafe file name %j with 400',
    async (name) => {
      const { context, session, projectId } = await signedIn();

      const res = await uploadRequest(context, session, projectId, new File(['x'], name));

      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: 'invalid-input' });
      expect(context.contents.calls.some((call) => call.operation === 'write-file')).toBe(false);
    },
  );

  it('rejects a request without a file part', async () => {
    const { context, session, projectId } = await signedIn();

    const res = await uploadRequest(context, session, projectId, null);

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: 'invalid-input' });
  });

  it('rejects an empty file', async () => {
    const { context, session, projectId } = await signedIn();

    const res = await uploadRequest(context, session, projectId, new File([], 'empty.txt'));

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: 'invalid-input' });
  });

  it('rejects a file larger than the limit with 413', async () => {
    const { context, session, projectId } = await signedIn();
    const oversized = new File([new Uint8Array(MAX_PROJECT_FILE_BYTES + 1)], 'big.bin');

    const res = await uploadRequest(context, session, projectId, oversized);

    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toMatchObject({ error: 'too-large' });
    expect(context.contents.calls.some((call) => call.operation === 'write-file')).toBe(false);
  });

  it('returns 404 for an unknown project', async () => {
    const context = createTestContext();
    const session = await signIn(context);

    const res = await uploadRequest(context, session, 'missing', new File(['x'], 'notes.txt'));

    expect(res.status).toBe(404);
  });

  it('reports a GitHub failure as 502', async () => {
    const { context, session, projectId } = await signedIn();
    context.contents.failNext('write-file', {
      kind: 'unauthorized',
      operation: 'write-file',
      message: 'Bad credentials',
    });

    const res = await uploadRequest(context, session, projectId, new File(['x'], 'notes.txt'));

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toMatchObject({
      error: 'github',
      message: 'Bad credentials',
    });
  });
});

describe('GET /api/projects/:id/files', () => {
  it('lists the files committed under docs/reference sorted by name', async () => {
    const { context, session, projectId } = await signedIn();
    context.contents.setFile('acme/todo-app', 'docs/reference/zeta.txt', 'zzz');
    context.contents.setFile('acme/todo-app', 'docs/reference/alpha.md', '# a');
    context.contents.setFile('acme/todo-app', 'docs/plans/v1.md', '# plan');

    const res = await context.app.request(`/api/projects/${projectId}/files`, {
      headers: { cookie: `${SESSION_COOKIE}=${session}` },
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      directory: 'docs/reference',
      files: [
        {
          name: 'alpha.md',
          path: 'docs/reference/alpha.md',
          sha: expect.any(String),
          size: 3,
        },
        {
          name: 'zeta.txt',
          path: 'docs/reference/zeta.txt',
          sha: expect.any(String),
          size: 3,
        },
      ],
    });
  });

  it('returns an empty list when the reference directory does not exist', async () => {
    const { context, session, projectId } = await signedIn();

    const res = await context.app.request(`/api/projects/${projectId}/files`, {
      headers: { cookie: `${SESSION_COOKIE}=${session}` },
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ directory: 'docs/reference', files: [] });
  });

  it('returns 404 for an unknown project', async () => {
    const context = createTestContext();
    const session = await signIn(context);

    const res = await context.app.request('/api/projects/missing/files', {
      headers: { cookie: `${SESSION_COOKIE}=${session}` },
    });

    expect(res.status).toBe(404);
  });

  it('reports a GitHub failure as 502', async () => {
    const { context, session, projectId } = await signedIn();
    context.contents.failNext('list-directory', {
      kind: 'network',
      operation: 'list-directory',
      message: 'offline',
    });

    const res = await context.app.request(`/api/projects/${projectId}/files`, {
      headers: { cookie: `${SESSION_COOKIE}=${session}` },
    });

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toMatchObject({ error: 'github', message: 'offline' });
  });
});
