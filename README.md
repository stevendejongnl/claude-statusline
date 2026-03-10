# claude-statusline

Real-time statusline for Claude Code. Shows context usage, active tools, running agents, and todo progress below your input.

Forked from [jarrodwatts/claude-hud](https://github.com/jarrodwatts/claude-hud) and stripped down heavily to suit personal needs — config system, layout variants, setup wizards, and all display toggles removed. Fixed configuration, always on.

## What it shows

```
[Sonnet | Team] ░░░░░░░░░░ 0% | mosaic/components git:(ORD-2052_de) | 11% (3h 21m) / 4% | ⏱️  4h 38m
✓ Bash ×15 | ✓ Read ×2 | ✓ Write ×1
```

- Model name + plan
- Context window fill (buffered for autocompact)
- Project path (2 levels) + git branch (max 10 chars, scrolls if longer)
- 5-hour and 7-day usage with reset times
- Session duration
- Active/completed tools, agents, todos

## Setup

Add to your Claude Code hooks (`~/.claude/settings.json`):

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "echo \"$CLAUDE_HOOK_DATA\" | node /path/to/claude-statusline/dist/index.js"
          }
        ]
      }
    ]
  }
}
```

## Build

```bash
npm install
npm run build
```
