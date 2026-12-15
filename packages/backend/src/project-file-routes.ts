import type { GitHubContents, GitHubResult } from '@yaaabk/github';
import type { ProjectsModule } from '@yaaabk/projects';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { fail, projectOrResponse } from './http';

/** Repository directory the Developer's uploaded reference files are committed to. */
export const PROJECT_REFERENCE_DIR = 'docs/reference';

/** Largest reference file upload accepted, in bytes. */
export const MAX_PROJECT_FILE_BYTES = 5 * 1024 * 1024;

/** A file committed under the Project's reference directory. */
export interface ProjectFileView {
  name: string;
  path: string;
  sha: string | null;
  size: number;
}

/** What an upload did to the repository. */
export type ProjectFileUploadStatus = 'created' | 'updated' | 'unchanged';

/** The result of uploading one reference file. */
export interface ProjectFileUploadResult {
  file: ProjectFileView;
  status: ProjectFileUploadStatus;
}

/**
 * Validates an uploaded file's name. Only a plain file name is accepted: path
 * separators, control characters and dot-only names are rejected so uploads
 * cannot escape the reference directory.
 */
export function validateProjectFileName(name: string): string | null {
  if (name.trim() === '') return 'A file name is required';
  if (name === '.' || name === '..') return 'The file name is not valid';
  if (name.includes('/') || name.includes('\\')) {
    return 'The file name cannot contain path separators';
  }
  for (const character of name) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < 0x20 || codePoint === 0x7f) {
      return 'The file name cannot contain control characters';
    }
  }
  if (Buffer.byteLength(name, 'utf8') > 255) {
    return 'The file name must be at most 255 bytes';
  }
  return null;
}

/** Maps a GitHub contents failure to the API's bad-gateway response. */
function githubFailure<T>(c: Context, result: Extract<GitHubResult<T>, { ok: false }>): Response {
  return fail(c, { kind: 'github', message: result.error.message }, 502 as ContentfulStatusCode);
}

/** Builds the `/api/projects/:id/files` routes for Project reference files. */
export function projectFileRoutes(projects: ProjectsModule, contents: GitHubContents): Hono {
  const app = new Hono();

  app.get('/api/projects/:id/files', async (c) => {
    const project = await projectOrResponse(c, projects, c.req.param('id'));
    if (project instanceof Response) return project;

    const listed = await contents.listDirectory(project.repoFullName, PROJECT_REFERENCE_DIR);
    if (!listed.ok) return githubFailure(c, listed);

    const files: ProjectFileView[] = listed.value
      .filter((entry) => entry.type === 'file')
      .map((entry) => ({
        name: entry.name,
        path: entry.path,
        sha: entry.sha,
        size: entry.size,
      }));
    return c.json({ directory: PROJECT_REFERENCE_DIR, files });
  });

  app.post('/api/projects/:id/files', async (c) => {
    const project = await projectOrResponse(c, projects, c.req.param('id'));
    if (project instanceof Response) return project;

    const declaredLength = Number(c.req.header('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_PROJECT_FILE_BYTES + 64 * 1024) {
      return fail(
        c,
        {
          kind: 'too-large',
          message: `Files must be at most ${MAX_PROJECT_FILE_BYTES / (1024 * 1024)} MB`,
        },
        413,
      );
    }

    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return fail(c, { kind: 'invalid-input', message: 'Expected a multipart file upload' }, 400);
    }
    const uploaded = form.get('file');
    if (uploaded === null || typeof uploaded === 'string') {
      return fail(c, { kind: 'invalid-input', message: 'A file is required' }, 400);
    }

    const name = uploaded.name;
    const invalidName = validateProjectFileName(name);
    if (invalidName !== null) {
      return fail(c, { kind: 'invalid-input', message: invalidName }, 400);
    }
    if (uploaded.size > MAX_PROJECT_FILE_BYTES) {
      return fail(
        c,
        {
          kind: 'too-large',
          message: `Files must be at most ${MAX_PROJECT_FILE_BYTES / (1024 * 1024)} MB`,
        },
        413,
      );
    }
    if (uploaded.size === 0) {
      return fail(c, { kind: 'invalid-input', message: 'The file is empty' }, 400);
    }

    const bytes = Buffer.from(await uploaded.arrayBuffer());
    const path = `${PROJECT_REFERENCE_DIR}/${name}`;
    const written = await contents.writeFile(project.repoFullName, path, {
      content: bytes.toString('base64'),
      encoding: 'base64',
      message: `docs: add reference file ${name} [skip ci]`,
    });
    if (!written.ok) return githubFailure(c, written);

    const result: ProjectFileUploadResult = {
      file: { name, path, sha: written.value.sha, size: bytes.length },
      status: written.value.status,
    };
    return c.json(result, written.value.status === 'created' ? 201 : 200);
  });

  return app;
}
