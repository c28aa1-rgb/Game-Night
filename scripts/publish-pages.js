// Deploy the browser files without switching branches or changing the worktree.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('./build-pages');

const cwd = path.resolve(__dirname, '..');
const git = (args, env = process.env) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
if (git(['status', '--porcelain'])) throw new Error('Commit the changes you want to publish first.');
git(['fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main',
  'refs/heads/gh-pages:refs/remotes/origin/gh-pages']);
const source = git(['rev-parse', 'HEAD']);
if (source !== git(['rev-parse', 'origin/main'])) {
  throw new Error('Publish from the commit currently on origin/main.');
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'game-night-publish-'));
try {
  const output = path.join(temp, 'site');
  build(output);
  const index = { ...process.env, GIT_INDEX_FILE: path.join(temp, 'index') };
  git(['--work-tree=' + output, 'add', '--force', '--all'], index);
  const tree = git(['write-tree'], index);
  if (tree === git(['rev-parse', 'origin/gh-pages^{tree}'])) {
    console.log('GitHub Pages already matches this build.');
  } else {
    const commit = git(['commit-tree', tree, '-p', 'origin/gh-pages', '-m', 'Publish Game Night from ' + source]);
    git(['push', 'origin', commit + ':refs/heads/gh-pages']);
    console.log('Pushed GitHub Pages build ' + commit);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
