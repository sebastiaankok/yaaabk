/**
 * Public domain types for the Projects Module.
 *
 * A Project is a Developer's software project, backed 1:1 by a GitHub (or, in
 * future, GitLab) repository and a Kubernetes namespace. Creating a Project
 * provisions both: a repository scaffolded from the YAAABK template, and a
 * namespace hosting the Project's application and agent infrastructure.
 *
 * Timestamps are ISO-8601 UTC strings, matching the rest of YAAABK: SQLite
 * stores them as TEXT and they sort lexicographically.
 */

import type { ProjectMode } from '@yaaabk/shared';

/** A Project as persisted and handed to the UI. */
export interface Project {
  /** Stable internal id (uuid). The namespace is derived from it. */
  id: string;
  /** GitHub repository and project name, e.g. `todo-app`. Immutable. */
  name: string;
  description: string;
  /** How the agent works with the Developer. */
  mode: ProjectMode;
  /** HTTPS URL of the backing repository, for the UI. */
  repoUrl: string;
  /** Full repository name, e.g. `acme/todo-app`. */
  repoFullName: string;
  /** Kubernetes namespace hosting the Project, `yaaabk-<short-uuid>`. */
  namespace: string;
  /** Public HTTPS URL the Project's HTTPRoute serves, e.g. `https://todo-app.otohgunga.nl`. */
  ingressUrl: string;
  /**
   * The model the Developer last started a Grill-Me Session with, in
   * `provider/model` form. `null` until the first session.
   */
  lastModel: string | null;
  /**
   * The OpenRouter model this Project's Agent Jobs use when an Issue does not
   * choose one, in `provider/model` form. `null` means the environment default
   * (`YAAABK_DEFAULT_MODEL`) applies.
   */
  agentModel: string | null;
  /** Commit SHA of the last successful deploy, or `null` if never deployed. */
  deployedCommitSha: string | null;
  /** How the last deploy ended, or `null` if the Project has never deployed. */
  lastDeployStatus: DeployStatus | null;
  /** When the last deploy finished, or `null` if it has never deployed. */
  lastDeployAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** How a Project's last deploy ended. */
export type DeployStatus = 'success' | 'failed';

/** The values needed to create a Project. */
export interface NewProject {
  name: string;
  description: string;
  mode: ProjectMode;
}

/**
 * The fields of a Project a Developer may change.
 *
 * `name` is absent: it is the repository and namespace identity, so it is fixed
 * for a Project's lifetime.
 */
export interface ProjectPatch {
  description?: string;
  mode?: ProjectMode;
  /**
   * Default model for this Project's Agent Jobs, or `null` to fall back to the
   * environment default. Grill-Me Sessions keep their own `lastModel`.
   */
  agentModel?: string | null;
}

/** The kinds of failure a Projects Module command can report. */
export type ProjectErrorKind =
  | 'invalid-input'
  | 'duplicate-name'
  | 'not-found'
  | 'repository'
  | 'scaffold'
  | 'kubernetes'
  | 'unknown';

/** A typed failure, never thrown across the module boundary. */
export interface ProjectError {
  kind: ProjectErrorKind;
  /** The operation that failed, e.g. `create`. */
  operation: string;
  message: string;
}

/** The result of a Projects Module command: either a value or a typed error. */
export type ProjectsResult<T> = { ok: true; value: T } | { ok: false; error: ProjectError };

/**
 * The provisioning steps `create` walks through, in order.
 *
 * `persist` is last: nothing is written to the store until every external
 * resource exists, so a failed creation never leaves a half-registered Project.
 */
export type ProvisioningStep = 'repository' | 'scaffold' | 'namespace' | 'rbac' | 'persist';

/**
 * A step lifecycle event, emitted so the UI can show creation progress.
 *
 * A step emits `started` immediately before it runs and `completed` after it
 * succeeds; a failing step emits `started` but never `completed`.
 */
export interface ProvisioningEvent {
  step: ProvisioningStep;
  status: 'started' | 'completed';
}

export interface CreateProjectOptions {
  /** Observes provisioning progress. Called synchronously as each step runs. */
  onProgress?: (event: ProvisioningEvent) => void;
}

/** The target a Project is exported to. */
export interface ExportProjectInput {
  /** GitHub username the repository is transferred to. */
  owner: string;
  /** Desired repository name after transfer. Defaults to the Project name. */
  repoName?: string;
}

/** The Projects Module's public contract. */
export interface ProjectsModule {
  /** Provisions the repository and cluster resources, then records the Project. */
  create(input: NewProject, options?: CreateProjectOptions): Promise<ProjectsResult<Project>>;
  /** Every Project, newest first. */
  list(): Promise<ProjectsResult<Project[]>>;
  get(id: string): Promise<ProjectsResult<Project>>;
  /** Updates the mutable metadata of a Project. */
  update(id: string, patch: ProjectPatch): Promise<ProjectsResult<Project>>;
  /** Records the model the Project last used for a Grill-Me Session. */
  rememberModel(id: string, model: string): Promise<ProjectsResult<Project>>;
  /** Tears down the Project's repository and cluster resources, then forgets it. */
  remove(id: string): Promise<ProjectsResult<void>>;
  /**
   * Transfers the Project's repository out of YAAABK to a Developer's GitHub
   * account.
   */
  export(id: string, input: ExportProjectInput): Promise<ProjectsResult<Project>>;
}

/**
 * The persistence port the Projects Module is built on.
 *
 * Deliberately synchronous, matching the Auth Module's `AuthStore`: the
 * production adapter is `bun:sqlite`, which is synchronous, and so is the fake.
 */
export interface ProjectStore {
  /** Persists a new Project. Throws a duplicate-name error on a clash. */
  create(project: Project): void;
  get(id: string): Project | undefined;
  getByName(name: string): Project | undefined;
  /** Every Project, newest first. */
  list(): Project[];
  update(project: Project): void;
  delete(id: string): void;
}
