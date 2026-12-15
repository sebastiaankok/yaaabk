/**
 * The Issue shape a Grill-Me Session agent reports through the reporting MCP
 * server. Shared so the server and the backend validate it identically.
 */

import { normaliseSummary } from './summary';

/** An issue as the agent reports it, before validation. */
export interface GeneratedIssueReport {
  title: string;
  body: string;
  /** One or two plain-English sentences; never part of the GitHub Issue body. */
  summary: string;
  labels: string[];
  depends_on: string[];
}

/** Whether the reported issue list is acceptable. */
export type GeneratedIssueReportResult =
  { ok: true; value: GeneratedIssueReport[] } | { ok: false; message: string };

/** Workflow labels YAAABK owns. Generated Issues always carry `ready`. */
const WORKFLOW_LABELS = new Set(['ready', 'refinement-needed', 'blocked', 'needs-human']);

function stringArray(value: unknown): string[] | undefined {
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return [...value];
  }
  return undefined;
}

/** Whether a body has an `## Acceptance criteria` section with a checkbox item. */
function hasAcceptanceCriteria(body: string): boolean {
  const lines = body.split(/\r?\n/);
  const heading = lines.findIndex((line) => /^##\s+Acceptance criteria\s*$/i.test(line.trim()));
  if (heading === -1) return false;
  for (let index = heading + 1; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (/^#{1,6}\s+/.test(line)) return false;
    if (/^[-*]\s+\[[ xX]\]\s+\S/.test(line)) return true;
  }
  return false;
}

/**
 * Validates and normalises an agent-reported Issue list.
 *
 * Rejects the whole list when any entry is malformed, so a session never stores
 * a half-formed draft. Every issue needs a title, summary, non-empty body with
 * an `## Acceptance criteria` checklist, labels including `ready` and a
 * `depends_on` array (empty when it has no dependencies). YAAABK never relabels
 * a generated Issue, so a report carrying another workflow label is rejected.
 */
export function normaliseGeneratedIssues(value: unknown): GeneratedIssueReportResult {
  if (!Array.isArray(value)) {
    return { ok: false, message: 'Issues must be a list' };
  }

  const issues: GeneratedIssueReport[] = [];
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'object' || item === null) {
      return { ok: false, message: `Issue at index ${index} is not an object` };
    }
    const { title, body, summary, labels, depends_on: dependsOn } = item as Record<string, unknown>;
    if (typeof title !== 'string' || title.trim() === '') {
      return { ok: false, message: `Issue at index ${index} is missing a title` };
    }
    const issueTitle = title.trim();
    const parsedSummary = normaliseSummary(summary);
    if (!parsedSummary.ok) {
      return { ok: false, message: `Issue "${issueTitle}" is missing a valid summary` };
    }
    if (typeof body !== 'string' || body.trim() === '') {
      return { ok: false, message: `Issue "${issueTitle}" is missing a body` };
    }
    if (!hasAcceptanceCriteria(body)) {
      return {
        ok: false,
        message: `Issue "${issueTitle}" needs an "## Acceptance criteria" section with at least one checkbox item`,
      };
    }
    if (!Array.isArray(labels)) {
      return { ok: false, message: `Issue "${issueTitle}" is missing labels; use ["ready"]` };
    }
    const parsedLabels = stringArray(labels);
    if (parsedLabels === undefined) {
      return { ok: false, message: `Issue "${issueTitle}" has a non-string labels entry` };
    }
    if (!parsedLabels.includes('ready')) {
      return { ok: false, message: `Issue "${issueTitle}" must include the "ready" label` };
    }
    const conflicting = parsedLabels.find(
      (label) => WORKFLOW_LABELS.has(label) && label !== 'ready',
    );
    if (conflicting !== undefined) {
      return {
        ok: false,
        message: `Issue "${issueTitle}" must not use the "${conflicting}" label; generated Issues are always ready`,
      };
    }
    if (!Array.isArray(dependsOn)) {
      return {
        ok: false,
        message: `Issue "${issueTitle}" is missing depends_on; use [] when there are no dependencies`,
      };
    }
    const parsedDependencies = stringArray(dependsOn);
    if (parsedDependencies === undefined) {
      return { ok: false, message: `Issue "${issueTitle}" has a non-string depends_on entry` };
    }
    issues.push({
      title: issueTitle,
      body,
      summary: parsedSummary.value,
      labels: parsedLabels,
      depends_on: parsedDependencies,
    });
  }
  return { ok: true, value: issues };
}
