import manifest from '../../package.json' with { type: 'json' };

const [tag] = process.argv.slice(2);
const expected = `v${manifest.version}`;

if (tag !== expected) {
  console.error(`Expected release tag "${expected}", got "${tag ?? '(none)'}".`);
  process.exitCode = 1;
}
