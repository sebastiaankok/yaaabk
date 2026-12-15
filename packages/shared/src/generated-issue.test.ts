import { describe, expect, it } from 'vitest';
import { normaliseGeneratedIssues, type GeneratedIssueReport } from './generated-issue';

const ACCEPTANCE = [
  '## What to build',
  '',
  'Persist a bookmark end to end.',
  '',
  '## Acceptance criteria',
  '',
  '- [ ] `bun test` passes and reports the new bookmark test.',
].join('\n');

function issue(overrides: Partial<GeneratedIssueReport> = {}): GeneratedIssueReport {
  return {
    title: 'Save a bookmark',
    body: ACCEPTANCE,
    summary: 'Save a link for later.',
    labels: ['ready'],
    depends_on: [],
    ...overrides,
  };
}

describe('normaliseGeneratedIssues', () => {
  it('accepts a complete issue and trims its title and summary', () => {
    const result = normaliseGeneratedIssues([
      {
        title: ' Save a bookmark ',
        body: ACCEPTANCE,
        summary: ' Save   a link for later. ',
        labels: ['ready'],
        depends_on: [],
      },
    ]);

    expect(result).toEqual({
      ok: true,
      value: [
        {
          title: 'Save a bookmark',
          body: ACCEPTANCE,
          summary: 'Save a link for later.',
          labels: ['ready'],
          depends_on: [],
        },
      ],
    });
  });

  it('keeps the labels the agent reported when ready is present', () => {
    const result = normaliseGeneratedIssues([
      issue({ title: 'Centre the card', labels: ['ready'] }),
      issue({
        title: 'Persist a bookmark',
        labels: ['ready', 'frontend'],
        depends_on: ['Centre the card'],
      }),
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((entry) => entry.labels)).toEqual([['ready'], ['ready', 'frontend']]);
    expect(result.value[1]?.depends_on).toEqual(['Centre the card']);
  });

  it('normalises the summary whitespace', () => {
    const result = normaliseGeneratedIssues([issue({ summary: '  Save   and\nfind bookmarks  ' })]);

    expect(result.ok && result.value[0]?.summary).toBe('Save and find bookmarks');
  });

  it('rejects a non-array payload', () => {
    const result = normaliseGeneratedIssues({ title: 'Save a bookmark' });

    expect(result.ok).toBe(false);
  });

  it('rejects an issue without a title', () => {
    const result = normaliseGeneratedIssues([issue({ title: '  ' })]);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('title');
  });

  it('rejects an issue without a summary', () => {
    const result = normaliseGeneratedIssues([
      { ...issue(), summary: undefined as unknown as string },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('summary');
  });

  it('rejects an empty or over-long summary on any issue', () => {
    expect(normaliseGeneratedIssues([issue({ summary: '   ' })]).ok).toBe(false);
    expect(normaliseGeneratedIssues([issue({ summary: 'x'.repeat(201) })]).ok).toBe(false);
  });

  it('rejects an issue without a body', () => {
    for (const body of [undefined, '', '   ']) {
      const result = normaliseGeneratedIssues([{ ...issue(), body: body as unknown as string }]);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toContain('body');
    }
  });

  it('rejects a body without an acceptance criteria section and checkbox item', () => {
    const missingHeading = normaliseGeneratedIssues([
      issue({ body: '## What to build\n\nPersist a bookmark.' }),
    ]);
    const missingCheckbox = normaliseGeneratedIssues([
      issue({ body: '## What to build\n\nPersist it.\n\n## Acceptance criteria\n\nIt works.' }),
    ]);

    expect(missingHeading.ok).toBe(false);
    if (!missingHeading.ok) expect(missingHeading.message).toContain('Acceptance criteria');
    expect(missingCheckbox.ok).toBe(false);
    if (!missingCheckbox.ok) expect(missingCheckbox.message).toContain('Acceptance criteria');
  });

  it('rejects an issue without labels or without the ready label', () => {
    const missing = normaliseGeneratedIssues([
      { ...issue(), labels: undefined as unknown as string[] },
    ]);
    const empty = normaliseGeneratedIssues([issue({ labels: [] })]);
    const other = normaliseGeneratedIssues([issue({ labels: ['refinement-needed'] })]);

    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.message).toContain('labels');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.message).toContain('ready');
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.message).toContain('ready');
  });

  it('rejects another workflow label alongside ready', () => {
    const result = normaliseGeneratedIssues([issue({ labels: ['ready', 'needs-human'] })]);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('needs-human');
  });

  it('rejects an issue without depends_on', () => {
    const result = normaliseGeneratedIssues([
      { ...issue(), depends_on: undefined as unknown as string[] },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('depends_on');
  });

  it('rejects a non-string labels or depends_on entry', () => {
    expect(normaliseGeneratedIssues([issue({ labels: [1 as unknown as string] })]).ok).toBe(false);
    expect(normaliseGeneratedIssues([issue({ depends_on: [1 as unknown as string] })]).ok).toBe(
      false,
    );
  });
});
