import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { RuleConfigSeverity, type Rule, type UserConfig } from '@commitlint/types';

const excludeFile = execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], {
  encoding: 'utf8',
}).trim();

const excluded = existsSync(excludeFile)
  ? readFileSync(excludeFile, 'utf8')
      .split('\n')
      .map((line) => line.trim().replace(/^\/|\/$/g, ''))
      .filter((line) => line && !line.startsWith('#'))
  : [];

const noMention: Rule = ({ raw }) => {
  const hit = (raw ?? '').replace(/`[^`]*`/g, '').match(/(?:^|[^\w`])(@[\w-]+)/);

  return [!hit, `${hit?.[1]} notifies a GitHub user; wrap it in backticks or drop the @`];
};

const noExcludedPath: Rule = ({ raw }) => {
  const hit = excluded.find((path) => (raw ?? '').toLowerCase().includes(path.toLowerCase()));

  return [!hit, `${hit} is in .git/info/exclude; never mention it`];
};

export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [{ rules: { 'no-mention': noMention, 'no-excluded-path': noExcludedPath } }],
  rules: {
    'type-enum': [
      RuleConfigSeverity.Error,
      'always',
      ['feat', 'fix', 'chore', 'refactor', 'docs', 'style', 'test', 'perf'],
    ],
    'header-max-length': [RuleConfigSeverity.Error, 'always', 60],
    'body-empty': [RuleConfigSeverity.Error, 'always'],
    'footer-empty': [RuleConfigSeverity.Error, 'always'],
    'no-mention': [RuleConfigSeverity.Error, 'always'],
    'no-excluded-path': [RuleConfigSeverity.Error, 'always'],
  },
} satisfies UserConfig;
