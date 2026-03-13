import { readStdin } from './stdin.js';
import { parseTranscript } from './transcript.js';
import { render } from './render/index.js';
import { countConfigs } from './config-reader.js';
import { getGitStatus } from './git.js';
import { getUsage } from './usage-api.js';
import type { RenderContext, UsageData } from './types.js';
import { fileURLToPath } from 'node:url';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

const ACCOUNT_ALIASES: Record<string, string> = {
  personal: 'PH',
  work: 'CS',
};

export type MainDeps = {
  readStdin: typeof readStdin;
  parseTranscript: typeof parseTranscript;
  countConfigs: typeof countConfigs;
  getGitStatus: typeof getGitStatus;
  getUsage: typeof getUsage;
  render: typeof render;
  now: () => number;
  log: (...args: unknown[]) => void;
};

export async function main(overrides: Partial<MainDeps> = {}): Promise<void> {
  const deps: MainDeps = {
    readStdin,
    parseTranscript,
    countConfigs,
    getGitStatus,
    getUsage,
    render,
    now: () => Date.now(),
    log: console.log,
    ...overrides,
  };

  try {
    const stdin = await deps.readStdin();

    if (!stdin) {
      deps.log('[claude-statusline] Initializing...');
      return;
    }

    const transcriptPath = stdin.transcript_path ?? '';
    const transcript = await deps.parseTranscript(transcriptPath);

    const { claudeMdCount, rulesCount, mcpCount, hooksCount } = await deps.countConfigs(stdin.cwd);

    const claudeDir = deriveClaudeDir(transcriptPath);
    const accountAlias = claudeDir?.includes('/accounts/')
      ? (ACCOUNT_ALIASES[path.basename(claudeDir)] ?? undefined)
      : undefined;
    const [gitStatus, usageData] = await Promise.all([
      deps.getGitStatus(stdin.cwd),
      deps.getUsage(claudeDir ? { claudeDir: () => claudeDir } : {}),
    ]);

    writeUsageFile(usageData, accountAlias);

    const sessionDuration = formatSessionDuration(transcript.sessionStart, deps.now);

    const ctx: RenderContext = {
      stdin,
      transcript,
      claudeMdCount,
      rulesCount,
      mcpCount,
      hooksCount,
      sessionDuration,
      gitStatus,
      usageData,
    };

    deps.render(ctx);
  } catch (error) {
    deps.log('[claude-statusline] Error:', error instanceof Error ? error.message : 'Unknown error');
  }
}

export function formatSessionDuration(sessionStart?: Date, now: () => number = () => Date.now()): string {
  if (!sessionStart) {
    return '';
  }

  const ms = now() - sessionStart.getTime();
  const mins = Math.floor(ms / 60000);

  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;

  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return `${hours}h ${remainingMins}m`;
}

function deriveClaudeDir(transcriptPath: string): string | undefined {
  const match = transcriptPath.match(/^(.*?\.claude(?:\/accounts\/[^/]+)?)\//);
  return match?.[1];
}

export function writeUsageFile(usageData: UsageData | null, orgAlias?: string): void {
  const filePath = path.join(os.homedir(), '.claude', 'plugins', 'claude-statusline', 'usage.txt');
  let content = '';

  if (usageData?.rateLimited) {
    content = '⚠ rate limited';
  } else if (usageData?.apiUnavailable) {
    content = '⚠ API err';
  } else if (usageData) {
    const limitReached = usageData.fiveHour === 100 || usageData.sevenDay === 100;
    if (limitReached) {
      const resetTime = usageData.fiveHour === 100
        ? formatResetTimePlain(usageData.fiveHourResetAt)
        : formatResetTimePlain(usageData.sevenDayResetAt);
      content = resetTime ? `⚠ Limit reached (resets ${resetTime})` : `⚠ Limit reached`;
    } else if (usageData.fiveHour !== null || usageData.sevenDay !== null) {
      const fiveHourReset = formatResetTimePlain(usageData.fiveHourResetAt);
      const fiveHourPart = fiveHourReset
        ? `${usageData.fiveHour ?? '--'}% (${fiveHourReset})`
        : `${usageData.fiveHour ?? '--'}%`;

      const sevenDayReset = formatResetTimePlain(usageData.sevenDayResetAt);
      const sevenDayPart = sevenDayReset
        ? `${usageData.sevenDay ?? '--'}% (${sevenDayReset})`
        : `${usageData.sevenDay ?? '--'}%`;

      content = `${fiveHourPart} / ${sevenDayPart}`;
    }
  }

  if (orgAlias) {
    content = content ? `${orgAlias} | ${content}` : orgAlias;
  }

  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, 'utf8');
  } catch {
    // Ignore write failures
  }
}

function formatResetTimePlain(resetAt: Date | null): string {
  if (!resetAt) return '';
  const diffMs = resetAt.getTime() - Date.now();
  if (diffMs <= 0) return '';

  const diffMins = Math.ceil(diffMs / 60000);
  if (diffMins < 60) return `${diffMins}m`;

  const hours = Math.floor(diffMins / 60);
  if (hours < 24) {
    const mins = diffMins % 60;
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }

  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours > 0 ? `${days}d ${remainingHours}h` : `${days}d`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void main();
}
