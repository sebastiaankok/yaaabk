import type {
  GitHubContents,
  GitHubDirectoryEntry,
  GitHubFile,
  WriteGitHubFileInput,
} from './contents';
import { githubError, kindForStatus, messageOf, toGitHubError } from './errors';
import type { GitHubError, GitHubErrorKind } from './types';

export interface GitHubContentsClientOptions {
  /** Token with `contents:write` on the repositories. */
  token: string;
  /** GitHub REST base URL. Defaults to `https://api.github.com`. */
  apiBaseUrl?: string;
  /** Injectable fetch, for tests. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
}

interface RawContentFile {
  path: string;
  sha: string;
  encoding?: string;
  content?: string;
}

interface RawContentEntry {
  name: string;
  path: string;
  sha: string;
  size?: number;
  type: 'file' | 'dir' | 'symlink';
}

interface RawWriteResponse {
  content?: { sha?: string };
}

/** Percent-encodes a repository path without touching its separators. */
function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/** Decodes GitHub's base64 file payload, tolerating embedded newlines. */
function decodeBytes(raw: RawContentFile): Buffer {
  const encoded = (raw.content ?? '').replace(/\s/g, '');
  return Buffer.from(encoded, 'base64');
}

/** Decodes GitHub's base64 file payload to text. */
function decodeContent(raw: RawContentFile): GitHubFile {
  return {
    path: raw.path,
    sha: raw.sha,
    content: decodeBytes(raw).toString('utf8'),
  };
}

/** Turns `content` into bytes according to its declared encoding. */
function encodeInput(input: WriteGitHubFileInput): Buffer {
  return input.encoding === 'base64'
    ? Buffer.from(input.content, 'base64')
    : Buffer.from(input.content, 'utf8');
}

/**
 * Builds the {@link GitHubContents} port on the REST API.
 *
 * Thin by design, matching the Issues and Pulls clients: it speaks only the
 * requests recording a Plan and uploading Project files need, maps failures to
 * typed errors, and turns an exhausted rate limit into the dedicated
 * `rate-limited` kind.
 */
export function createGitHubContentsClient(options: GitHubContentsClientOptions): GitHubContents {
  const apiBaseUrl = (options.apiBaseUrl ?? 'https://api.github.com').replace(/\/$/, '');
  const fetchImpl = options.fetch ?? fetch;

  const headers = (): Record<string, string> => ({
    authorization: `Bearer ${options.token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'content-type': 'application/json',
  });

  async function errorMessage(response: Response): Promise<string> {
    const body = (await response.json().catch(() => undefined)) as
      { message?: unknown } | undefined;
    if (body !== undefined && typeof body.message === 'string' && body.message !== '') {
      return body.message;
    }
    return `${response.status} ${response.statusText}`.trim();
  }

  /** Classifies a failed response, preferring an exhausted rate limit. */
  async function failure(response: Response, operation: string): Promise<GitHubError> {
    const message = await errorMessage(response);
    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    const rateLimited = (response.status === 403 || response.status === 429) && remaining === '0';
    const kind: GitHubErrorKind = rateLimited ? 'rate-limited' : kindForStatus(response.status);
    const details: { statusCode: number; resetAt?: string } = { statusCode: response.status };
    if (rateLimited && reset !== null && /^\d+$/.test(reset)) {
      details.resetAt = new Date(Number(reset) * 1000).toISOString();
    }
    return { kind, operation, message, ...details };
  }

  /** Runs one request, decoding JSON and mapping any failure to a typed error. */
  async function send<T>(operation: string, request: () => Promise<Response>): Promise<T> {
    let response: Response;
    try {
      response = await request();
    } catch (cause) {
      throw githubError('network', messageOf(cause), {}, cause);
    }
    if (!response.ok) {
      throw await failure(response, operation);
    }
    if (response.status === 204) {
      return undefined as T;
    }
    try {
      return (await response.json()) as T;
    } catch (cause) {
      throw githubError('unknown', 'GitHub returned an unreadable response', {}, cause);
    }
  }

  /** Reads one file's raw GitHub response, mapping `404` to absence. */
  async function readRaw(repo: string, path: string): Promise<RawContentFile | null> {
    try {
      return await send<RawContentFile>('read-file', () =>
        fetchImpl(`${apiBaseUrl}/repos/${repo}/contents/${encodePath(path)}`, {
          method: 'GET',
          headers: headers(),
        }),
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { kind?: unknown }).kind === 'not-found'
      ) {
        return null;
      }
      throw error;
    }
  }

  return {
    async readFile(repo, path) {
      try {
        const raw = await readRaw(repo, path);
        return { ok: true, value: raw === null ? null : decodeContent(raw) };
      } catch (error) {
        return { ok: false, error: toGitHubError('read-file', error) };
      }
    },

    async listDirectory(repo, path) {
      try {
        let entries: RawContentEntry[];
        try {
          const raw = await send<RawContentEntry[] | RawContentEntry>('list-directory', () =>
            fetchImpl(`${apiBaseUrl}/repos/${repo}/contents/${encodePath(path)}`, {
              method: 'GET',
              headers: headers(),
            }),
          );
          entries = Array.isArray(raw) ? raw : [raw];
        } catch (error) {
          if (
            typeof error === 'object' &&
            error !== null &&
            (error as { kind?: unknown }).kind === 'not-found'
          ) {
            entries = [];
          } else {
            throw error;
          }
        }
        const value: GitHubDirectoryEntry[] = entries
          .filter((entry): entry is RawContentEntry => entry.type !== undefined)
          .map((entry) => ({
            name: entry.name,
            path: entry.path,
            sha: entry.sha,
            size: entry.size ?? 0,
            type: entry.type,
          }));
        return { ok: true, value };
      } catch (error) {
        return { ok: false, error: toGitHubError('list-directory', error) };
      }
    },

    async writeFile(repo, path, input) {
      try {
        const existing = await readRaw(repo, path);
        const bytes = encodeInput(input);
        if (existing !== null && decodeBytes(existing).equals(bytes)) {
          return { ok: true, value: { status: 'unchanged', sha: existing.sha } };
        }

        const payload: { message: string; content: string; sha?: string } = {
          message: input.message,
          content: bytes.toString('base64'),
        };
        if (existing !== null) payload.sha = existing.sha;

        const raw = await send<RawWriteResponse>(
          existing === null ? 'create-file' : 'update-file',
          () =>
            fetchImpl(`${apiBaseUrl}/repos/${repo}/contents/${encodePath(path)}`, {
              method: 'PUT',
              headers: headers(),
              body: JSON.stringify(payload),
            }),
        );
        return {
          ok: true,
          value: {
            status: existing === null ? 'created' : 'updated',
            sha: raw.content?.sha ?? existing?.sha ?? null,
          },
        };
      } catch (error) {
        return { ok: false, error: toGitHubError('write-file', error) };
      }
    },
  };
}
