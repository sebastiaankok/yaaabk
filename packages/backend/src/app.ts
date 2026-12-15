import type { AgentManager } from '@yaaabk/agents';
import type { AuthModule } from '@yaaabk/auth';
import type { CiTracker } from '@yaaabk/ci-tracker';
import type { CostControlModule, ModelCatalogue } from '@yaaabk/cost-control';
import type { IssueSyncModule, GitHubContents } from '@yaaabk/github';
import type { GrillSessionsModule } from '@yaaabk/grill-me';
import type { IssuesModule } from '@yaaabk/issues';
import type { PlansModule } from '@yaaabk/plans';
import type { ProjectsModule } from '@yaaabk/projects';
import type { SettingsModule } from '@yaaabk/settings';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { UpgradeWebSocket } from 'hono/ws';
import { authRoutes, requireAuth, type AuthRoutesOptions } from './auth-routes';
import { agentRoutes } from './agent-routes';
import { ciRoutes } from './ci-routes';
import { grillRoutes, type GrillRoutesOptions } from './grill-routes';
import { issueRoutes } from './issue-routes';
import { issueSyncRoutes } from './issue-sync-routes';
import { modelRoutes } from './model-routes';
import { overviewRoutes } from './overview-routes';
import { planRoutes } from './plan-routes';
import { projectFileRoutes } from './project-file-routes';
import { projectRoutes } from './project-routes';
import { settingsRoutes } from './settings-routes';
import { statsRoutes } from './stats-routes';

/** Origin the browser app is served from in development. */
export const DEFAULT_WEB_ORIGIN = 'http://localhost:5173';

export interface AppOptions {
  /**
   * The Auth Module. The Bun entrypoint wires the SQLite-backed module; tests
   * inject one built on the in-memory store and fakes.
   */
  auth: AuthModule;
  /**
   * The Projects Module. The Bun entrypoint wires the real K8s, Template and
   * GitHub adapters; tests inject fakes.
   */
  projects: ProjectsModule;
  /** The Plans Module. Tests inject one over an in-memory store. */
  plans: PlansModule;
  /** The Issues Module. Tests inject one over an in-memory store. */
  issues: IssuesModule;
  /** The Issue sync Module. Tests inject one over a fake GitHub. */
  issueSync: IssueSyncModule;
  /** The repository-contents port used to commit an accepted Plan. */
  contents: GitHubContents;
  /** Interactive terminal sessions. Tests inject one over a fake runtime. */
  grillSessions: GrillSessionsModule;
  /** Bun's WebSocket upgrader; omitted in unit tests. */
  upgradeWebSocket?: UpgradeWebSocket;
  /** Extra seams for terminal route tests. */
  grillRoutesOptions?: Omit<GrillRoutesOptions, 'upgradeWebSocket'>;
  /** The Agent Manager Module. Tests inject one over a mock cluster. */
  agents: AgentManager;
  /** The CI Tracker Module. Tests inject one over fake GitHub ports. */
  ciTracker: CiTracker;
  /** The Settings Module. Tests inject one over an in-memory store. */
  settings: SettingsModule;
  /** The live OpenRouter model catalogue the Plan page offers. */
  models: ModelCatalogue;
  /**
   * Per-Issue budgets, when the deployment has them configured. Tests may omit
   * it; the Issue detail then simply has no budget summary endpoint.
   */
  issueBudgets?: CostControlModule;
  /** Model used when neither the request nor the Project chooses one. */
  defaultModel: string;
  /** Forwarded to {@link authRoutes}. */
  authRoutesOptions?: AuthRoutesOptions;
  /** Origin allowed to call the API with credentials. Defaults to {@link DEFAULT_WEB_ORIGIN}. */
  webOrigin?: string;
}

/** Builds the YAAABK REST API. */
export function createApp(options: AppOptions): Hono {
  const app = new Hono();

  // Must run before the auth routes so it can answer CORS preflights.
  app.use(
    '/api/*',
    cors({
      origin: options.webOrigin ?? DEFAULT_WEB_ORIGIN,
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  );

  app.get('/health', (c) => c.json({ status: 'ok' }));

  // Everything else under /api requires a valid session; the /api/auth routes
  // short-circuit inside the middleware.
  app.use('/api/*', requireAuth(options.auth));

  app.route('/', authRoutes(options.auth, options.authRoutesOptions));
  app.route('/', projectRoutes(options.projects, options.models));
  app.route(
    '/',
    planRoutes(
      options.projects,
      options.plans,
      options.issues,
      options.issueSync,
      options.contents,
    ),
  );
  app.route(
    '/',
    issueRoutes(options.issues, options.projects, options.models, options.issueBudgets),
  );
  app.route('/', issueSyncRoutes(options.issueSync, options.projects));
  app.route('/', projectFileRoutes(options.projects, options.contents));
  app.route('/', agentRoutes(options.agents, options.projects));
  app.route('/', statsRoutes(options.issues, options.agents, options.projects));
  app.route('/', overviewRoutes(options.projects, options.plans, options.issues, options.agents));
  app.route(
    '/',
    grillRoutes(options.grillSessions, options.projects, options.plans, {
      ...options.grillRoutesOptions,
      catalogue: options.models,
      ...(options.upgradeWebSocket === undefined
        ? {}
        : { upgradeWebSocket: options.upgradeWebSocket }),
    }),
  );
  app.route('/', modelRoutes(options.models, options.defaultModel));
  app.route('/', ciRoutes(options.ciTracker));
  app.route(
    '/',
    settingsRoutes(options.settings, {
      catalogue: options.models,
      defaultModel: options.defaultModel,
    }),
  );

  return app;
}
