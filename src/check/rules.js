import {
  checkCloudHooks,
  checkGuide,
  checkMergeGuard,
  checkSettings,
  settingsFile,
} from "./claude.js";
import {
  checkApproval,
  checkBranch,
  checkPinning,
  checkPushProtection,
  checkReports,
  hasChecks,
} from "./settings.js";

export const rules = [
  {
    id: "claude-md",
    name: "Claude gets this repo's instructions",
    why: "A cloud session only knows what's in the repo, not what's on your computer.",
    fix: "Commit a short CLAUDE.md that says what the repo is, how to run its checks and what its conventions are. Keep everything it loads in the repo.",
    check: checkGuide,
  },
  {
    id: "claude-settings",
    name: "The repo has its own Claude Code settings",
    why: "Hooks and permission rules only reach a cloud session from the repo.",
    fix: `Commit ${settingsFile}. Settings in ~/.claude don't count, because cloud sessions never see them.`,
    check: checkSettings,
  },
  {
    id: "merge-guard",
    name: "Claude has to ask before it merges",
    why: "GitHub can't tell Claude from the person whose access it uses.",
    fix: `Add "Bash(gh pr merge *)" to permissions.ask in ${settingsFile}, or a PreToolUse hook on Bash that asks before any merge. A hook can also catch merges through gh api.`,
    check: checkMergeGuard,
  },
  {
    id: "cloud-hooks",
    name: "The repo's hooks can run in a cloud session",
    why: "A cloud session is a fresh Linux computer. A hook that can't run there doesn't protect anything.",
    fix:
      "Commit each hook's script to the repo. Run it with programs Linux has and addresses it can reach. For a Node script, set the command to node and the args to the script's path, starting with $" +
      "{CLAUDE_PROJECT_DIR}/.",
    check: checkCloudHooks,
  },
  {
    id: "pull-requests",
    isOnGitHub: true,
    name: "The main branch only changes through a PR",
    why: "Without this, anyone with access, Claude included, can push straight to it.",
    fix: 'On GitHub, open Settings > Rules > Rulesets and add a branch ruleset for the default branch with "Require a pull request before merging". Leave the bypass list empty.',
    check: (context) =>
      checkBranch(context, {
        types: ["pull_request"],
        bypass: ["never", "pull_requests_only", "pull_request"],
        isEnough: () => true,
        classicField: "required_pull_request_reviews",
      }),
  },
  {
    id: "required-check",
    isOnGitHub: true,
    name: "A PR can't merge until a check passes",
    why: "It stops broken code from merging, whoever wrote it.",
    fix: 'In a branch ruleset for the default branch, turn on "Require status checks to pass" and add the check your tests run in. Leave the bypass list empty.',
    check: (context) =>
      checkBranch(context, {
        types: ["required_status_checks", "workflows"],
        isEnough: hasChecks,
        classicField: "required_status_checks",
      }),
  },
  {
    id: "approval",
    isOnGitHub: true,
    name: "Someone else approves each PR",
    why: "A second person can catch what the author and Claude missed.",
    fix: "In a branch ruleset for the default branch, set the required approvals to 1. Leave the bypass list empty.",
    check: checkApproval,
  },
  {
    id: "pinned-actions",
    isOnGitHub: true,
    name: "GitHub only runs actions pinned to an exact commit",
    why: "A tag like v4 can be moved to different code. A full commit SHA can't.",
    fix: 'Pin each action to a full SHA first. Then, in Settings > Actions > General, turn on "Require actions to be pinned to a full-length commit SHA".',
    check: checkPinning,
  },
  {
    id: "push-protection",
    isOnGitHub: true,
    name: "GitHub blocks pushes that contain a password or key",
    why: "Once a secret is in a public repo, it's no longer secret.",
    fix: "In Settings > Advanced Security, turn on push protection.",
    check: checkPushProtection,
  },
  {
    id: "vulnerability-reports",
    isOnGitHub: true,
    name: "People can report a security problem privately",
    why: "Otherwise the only place to tell you is a public issue.",
    fix: "In Settings > Advanced Security, turn on private vulnerability reporting.",
    check: checkReports,
  },
];
