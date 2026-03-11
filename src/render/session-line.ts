import type { RenderContext } from '../types.js';
import { isLimitReached } from '../types.js';
import { getBufferedPercent, getModelName } from '../stdin.js';
import { coloredBar, cyan, dim, magenta, red, yellow, getContextColor, RESET } from './colors.js';

const BRANCH_MAX = 10;
const SCROLL_STEP_MS = 500;
const SCROLL_PAUSE_FRAMES = 4;

function scrollBranch(branch: string, now: number = Date.now()): string {
  if (branch.length <= BRANCH_MAX) return branch;

  const scrollLen = branch.length - BRANCH_MAX;
  const totalFrames = SCROLL_PAUSE_FRAMES + scrollLen + SCROLL_PAUSE_FRAMES;
  const frame = Math.floor(now / SCROLL_STEP_MS) % totalFrames;
  const offset = Math.max(0, Math.min(scrollLen, frame - SCROLL_PAUSE_FRAMES));
  return branch.slice(offset, offset + BRANCH_MAX);
}

export function renderSessionLine(ctx: RenderContext): string {
  const model = getModelName(ctx.stdin);
  const percent = getBufferedPercent(ctx.stdin);
  const bar = coloredBar(percent);

  const parts: string[] = [];

  const showPlanName = ctx.usageData?.planName;
  const modelDisplay = showPlanName ? `${model} | ${ctx.usageData!.planName}` : model;
  parts.push(`${cyan(`[${modelDisplay}]`)} ${bar} ${getContextColor(percent)}${percent}%${RESET}`);

  if (ctx.stdin.cwd) {
    const segments = ctx.stdin.cwd.split(/[/\\]/).filter(Boolean);
    const projectPath = segments.length > 0 ? segments.slice(-2).join('/') : '/';

    let gitPart = '';
    if (ctx.gitStatus) {
      const gitParts: string[] = [scrollBranch(ctx.gitStatus.branch)];

      if (ctx.gitStatus.isDirty) {
        gitParts.push('*');
      }

      if (ctx.gitStatus.ahead > 0) {
        gitParts.push(` ↑${ctx.gitStatus.ahead}`);
      }
      if (ctx.gitStatus.behind > 0) {
        gitParts.push(` ↓${ctx.gitStatus.behind}`);
      }

      gitPart = ` ${magenta('git:(')}${cyan(gitParts.join(''))}${magenta(')')}`;
    }

    parts.push(`${yellow(projectPath)}${gitPart}`);
  }

  if (ctx.mcpCount > 0) {
    parts.push(dim(`${ctx.mcpCount} MCPs`));
  }

  if (ctx.usageData?.planName) {
    if (ctx.usageData.rateLimited) {
      parts.push(yellow(`⚠ rate limited`));
    } else if (ctx.usageData.apiUnavailable) {
      parts.push(yellow(`usage: ⚠`));
    } else if (isLimitReached(ctx.usageData)) {
      const resetTime = ctx.usageData.fiveHour === 100
        ? formatResetTime(ctx.usageData.fiveHourResetAt)
        : formatResetTime(ctx.usageData.sevenDayResetAt);
      parts.push(red(`⚠ Limit reached${resetTime ? ` (resets ${resetTime})` : ''}`));
    } else {
      const fiveHourDisplay = formatUsagePercent(ctx.usageData.fiveHour);
      const fiveHourReset = formatResetTime(ctx.usageData.fiveHourResetAt);
      const fiveHourPart = fiveHourReset
        ? `${fiveHourDisplay} (${fiveHourReset})`
        : `${fiveHourDisplay}`;

      const sevenDay = ctx.usageData.sevenDay;
      const sevenDayDisplay = formatUsagePercent(sevenDay);
      const sevenDayReset = formatResetTime(ctx.usageData.sevenDayResetAt);
      const sevenDayPart = sevenDayReset
        ? `${sevenDayDisplay} (${sevenDayReset})`
        : `${sevenDayDisplay}`;

      parts.push(`${fiveHourPart} / ${sevenDayPart}`);
    }
  }

  if (ctx.sessionDuration) {
    parts.push(dim(`⏱️  ${ctx.sessionDuration}`));
  }

  let line = parts.join(' | ');

  if (percent >= 85) {
    const usage = ctx.stdin.context_window?.current_usage;
    if (usage) {
      const input = formatTokens(usage.input_tokens ?? 0);
      const cache = formatTokens((usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0));
      line += dim(` (in: ${input}, cache: ${cache})`);
    }
  }

  return line;
}

function formatTokens(n: number): string {
  if (n >= 1000000) {
    return `${(n / 1000000).toFixed(1)}M`;
  }
  if (n >= 1000) {
    return `${(n / 1000).toFixed(0)}k`;
  }
  return n.toString();
}

function formatUsagePercent(percent: number | null): string {
  if (percent === null) {
    return dim('--');
  }
  const color = getContextColor(percent);
  return `${color}${percent}%${RESET}`;
}

function formatResetTime(resetAt: Date | null): string {
  if (!resetAt) return '';
  const now = new Date();
  const diffMs = resetAt.getTime() - now.getTime();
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
