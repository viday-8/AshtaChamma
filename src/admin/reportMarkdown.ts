import type { StoredReport } from '../net/telemetryTypes';

/**
 * A bug report as plain text that can be pasted straight to whoever fixes it (or to an AI helper):
 * what the player said, what the app did in the last steps, the game's state, and the device.
 */
export function reportToMarkdown(report: StoredReport): string {
  const when = new Date(report.ts).toISOString();
  const lines: string[] = [];
  lines.push(`# Bug report #${report.id}`, '', `Received: ${when}`, `Reported by: ${report.by ? report.by.name : 'Guest user'}`, '', '## What the player said', '', report.issue, '');
  lines.push('## Last steps (oldest first)', '');
  if (report.steps.length === 0) lines.push('_No steps were recorded._', '');
  for (const s of report.steps) {
    lines.push(`${s.n}. [${s.clock ? `game ${s.clock}, ` : ''}+${(s.at / 1000).toFixed(1)}s] **${s.kind}**: ${s.text}`);
    if (s.detail) lines.push(`   - ${s.detail.replace(/\n/g, ' ')}`);
  }
  if (report.steps.length) lines.push('');
  if (report.snapshot) lines.push('## Game state when the report was sent', '', '```json', report.snapshot, '```', '');
  lines.push('## Device', '');
  for (const [key, value] of Object.entries(report.env)) lines.push(`- ${key}: ${String(value)}`);
  lines.push('');
  return lines.join('\n');
}
