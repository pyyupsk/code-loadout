const BLOCKS = new Set([
  'IfStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'SwitchStatement',
  'TryStatement',
  'BlockStatement',
  'LabeledStatement',
  'FunctionDeclaration',
  'ClassDeclaration',
]);

const DECLARATION_GROUPS = new Map([
  ['TSTypeAliasDeclaration', 'type'],
  ['TSInterfaceDeclaration', 'type'],
  ['VariableDeclaration', 'variable'],
  ['FunctionDeclaration', 'function'],
  ['TSDeclareFunction', 'function'],
]);

const unwrap = (statement) =>
  (statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration') &&
  statement.declaration
    ? statement.declaration
    : statement;

function changesDeclarationGroup(before, statement) {
  const previousGroup = DECLARATION_GROUPS.get(unwrap(before).type);
  const nextGroup = DECLARATION_GROUPS.get(unwrap(statement).type);

  return previousGroup !== undefined && nextGroup !== undefined && previousGroup !== nextGroup;
}

function blockLike(statement, text) {
  const node = unwrap(statement);

  if (!BLOCKS.has(node.type)) {
    return false;
  }

  return text.slice(node.range[0], node.range[1]).trimEnd().endsWith('}');
}

const multiLine = (node, text) => text.slice(node.range[0], node.range[1]).includes('\n');

const padding = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    docs: {
      description:
        'Separate top-level declaration groups, braced blocks, and returns with blank lines.',
    },
    schema: [],
    messages: {
      group: 'Put a blank line between declaration groups.',
      after: 'Put a blank line after this block.',
      before: 'Put a blank line before this block.',
      return: 'Put a blank line before this return.',
    },
  },
  create(context) {
    const text = context.sourceCode.text;

    const blankBetween = (a, b) => /\n[ \t]*\r?\n/.test(text.slice(a.range[1], b.range[0]));
    const sameLine = (a, b) => !text.slice(a.range[1], b.range[0]).includes('\n');

    const check = (statements, topLevel = false) => {
      for (let index = 1; index < statements.length; index++) {
        const before = statements[index - 1];
        const statement = statements[index];

        if (blankBetween(before, statement) || sameLine(before, statement)) {
          continue;
        }

        let messageId = null;

        if (topLevel && changesDeclarationGroup(before, statement)) {
          messageId = 'group';
        } else if (blockLike(before, text)) {
          messageId = 'after';
        } else if (statement.type === 'ReturnStatement') {
          messageId = 'return';
        } else if (blockLike(statement, text) && multiLine(statement, text)) {
          messageId = 'before';
        }

        if (!messageId) {
          continue;
        }

        context.report({
          node: statement,
          messageId,
          // Keep trailing comments attached to their statements.
          fix: (fixer) => {
            const eol = text.indexOf('\n', before.range[1]);

            return fixer.insertTextAfterRange([eol, eol], '\n');
          },
        });
      }
    };

    return {
      Program: (node) => check(node.body, true),
      BlockStatement: (node) => check(node.body),
      StaticBlock: (node) => check(node.body),
      SwitchCase: (node) => check(node.consequent),
    };
  },
};

export default {
  meta: { name: 'spacing' },
  rules: { padding },
};
