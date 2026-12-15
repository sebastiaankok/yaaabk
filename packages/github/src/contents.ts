import type { GitHubResult } from './types';

/**
 * Public types for the repository-contents side of the GitHub integration.
 *
 * YAAABK commits an accepted Plan and Developer-uploaded reference files into
 * its Project repository. The `GitHubContents` port is deliberately narrow —
 * read one file, write one file, list one directory on the default branch — so
 * callers stay testable without a network.
 */

/** A file read from a repository, already decoded to text. */
export interface GitHubFile {
  path: string;
  /** The blob SHA, which an update must send back to GitHub. */
  sha: string;
  content: string;
}

/** One entry in a repository directory. */
export interface GitHubDirectoryEntry {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink';
}

/** How a write's `content` string is encoded. Defaults to `utf-8`. */
export type GitHubFileEncoding = 'utf-8' | 'base64';

/** The values needed to create or update a file. */
export interface WriteGitHubFileInput {
  /**
   * The full file contents. By default this is UTF-8 text; set `encoding` to
   * `base64` for binary uploads.
   */
  content: string;
  /** How `content` is encoded. Defaults to `utf-8`. */
  encoding?: GitHubFileEncoding;
  /** The commit message. */
  message: string;
}

/** What a write actually did. */
export type GitHubFileWriteStatus = 'created' | 'updated' | 'unchanged';

/** The outcome of a create-or-update request. */
export interface GitHubFileWrite {
  status: GitHubFileWriteStatus;
  /**
   * The file's blob SHA after the write. `null` when GitHub did not return one.
   */
  sha: string | null;
}

/**
 * The port the accepted-Plan recorder and Project file uploads run through.
 *
 * Writes target the repository's default branch: no branch is sent, so GitHub
 * applies its own default. An identical write is a no-op, making retries
 * idempotent.
 */
export interface GitHubContents {
  /** Reads one file, or `null` when it does not exist. */
  readFile(repo: string, path: string): Promise<GitHubResult<GitHubFile | null>>;
  /**
   * Lists the files and directories directly under a repository path. A missing
   * directory is an empty list.
   */
  listDirectory(repo: string, path: string): Promise<GitHubResult<GitHubDirectoryEntry[]>>;
  /**
   * Creates the file, or updates it when its content differs. An identical
   * content makes no commit and reports `unchanged`.
   */
  writeFile(
    repo: string,
    path: string,
    input: WriteGitHubFileInput,
  ): Promise<GitHubResult<GitHubFileWrite>>;
}
