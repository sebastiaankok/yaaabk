/// <reference types="bun" />
import { Database } from 'bun:sqlite';
import * as bunTest from 'bun:test';
import { createSqliteProjectStore, type SqliteDatabase } from './sqlite-project-store';
import { projectStoreContract, type StoreTestApi } from './store-contract';

/**
 * Holds the SQLite store to the same contract as the in-memory store. It runs
 * under `bun test` (not vitest) because `bun:sqlite` is Bun-only; see the
 * package's `test:integration` script.
 */
projectStoreContract(bunTest as unknown as StoreTestApi, () =>
  createSqliteProjectStore(new Database(':memory:') as unknown as SqliteDatabase),
);

bunTest.describe('ingress URL on an existing database', () => {
  bunTest.it('adds the column and backfills the default URL for old projects', () => {
    const database = new Database(':memory:');
    database.exec(`
      CREATE TABLE projects (
        id                 TEXT PRIMARY KEY,
        name               TEXT NOT NULL UNIQUE,
        description        TEXT NOT NULL,
        mode               TEXT NOT NULL,
        repo_url           TEXT NOT NULL,
        repo_full_name     TEXT NOT NULL,
        namespace          TEXT NOT NULL,
        created_at         TEXT NOT NULL,
        updated_at         TEXT NOT NULL
      );
    `);
    database
      .prepare(
        `INSERT INTO projects
           (id, name, description, mode, repo_url, repo_full_name, namespace, created_at, updated_at)
         VALUES ('old-project', 'todo-app', 'A list', 'guided', 'https://github.com/acme/todo-app', 'acme/todo-app', 'yaaabk-a1b2c3d4', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      )
      .run();

    const store = createSqliteProjectStore(database as unknown as SqliteDatabase);

    bunTest.expect(store.get('old-project')?.ingressUrl).toBe('https://todo-app.otohgunga.nl');
  });
});
