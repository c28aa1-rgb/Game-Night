const { execFileSync } = require('node:child_process');

// Read once, at server startup or Pages build time. Both use the source
// revision, since the generated gh-pages commit has its own unrelated ID.
function sourceRevision() {
  let value = process.env.RENDER_GIT_COMMIT;
  if (!value) {
    try {
      value = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
        cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      return null;
    }
  }
  return /^[a-f0-9]{40}$/i.test(value) ? value.toLowerCase() : null;
}

module.exports = { revision: sourceRevision() };
