import path from 'node:path';

const singleDashFilename = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Allow at most one dash in a filename.',
    },
    schema: [],
    messages: {
      multiDash: 'Filename "{{name}}" has {{count}} dashes; at most one is allowed.',
    },
  },
  create(context) {
    return {
      Program(node) {
        const name = path.basename(context.filename);
        const count = (name.match(/-/g) ?? []).length;

        if (count > 1) {
          context.report({
            node,
            messageId: 'multiDash',
            data: { name, count: String(count) },
          });
        }
      },
    };
  },
};

export default {
  meta: { name: 'filename' },
  rules: { 'single-dash': singleDashFilename },
};
