#!/usr/bin/env node
/**
 * Sets up the admin account. Run:  npm run admin:setup
 *
 * It asks for a username and a password on this computer, then stores only a salted hash of the
 * password (never the password) as three secrets:
 *   - in server/.dev.vars (used by `npm run api:dev`; this file is not committed), and
 *   - on Cloudflare, if you say yes (`wrangler secret put`), for the production Worker.
 * Run it again any time to change the username or password.
 */
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ITERATIONS = 100_000; // keep in step with PBKDF2_ITERATIONS in server/src/adminAuth.ts
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Do not echo the characters of the password.
      rl._writeToOutput = (text) => {
        if (text.includes(question)) process.stdout.write(question);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  return `pbkdf2$${ITERATIONS}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const username = (await ask('Admin username: ')).trim();
if (username.length < 3) {
  console.error('The username needs at least 3 characters.');
  process.exit(1);
}
const password = await ask('Admin password (at least 10 characters, not shown): ', { hidden: true });
const again = await ask('Type the password again: ', { hidden: true });
if (password.length < 10) {
  console.error('The password needs at least 10 characters.');
  process.exit(1);
}
if (password !== again) {
  console.error('The two passwords are not the same. Nothing was saved.');
  process.exit(1);
}

const secrets = {
  ADMIN_USERNAME: username,
  ADMIN_PASSWORD_HASH: hashPassword(password),
  ADMIN_TOKEN_SECRET: randomBytes(32).toString('hex'),
};

const devVars = Object.entries(secrets).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
writeFileSync(join(root, 'server', '.dev.vars'), devVars, { mode: 0o600 });
console.log('\nSaved to server/.dev.vars (used by "npm run api:dev"; not committed to git).');

const upload = (await ask('Also save them on Cloudflare for the live site? (y/N) ')).trim().toLowerCase();
if (upload === 'y' || upload === 'yes') {
  for (const [name, value] of Object.entries(secrets)) {
    const run = spawnSync('npx', ['wrangler', 'secret', 'put', name, '--config', 'wrangler.toml'], {
      cwd: root,
      input: value,
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    if (run.status !== 0) {
      console.error(`\nCould not save ${name} on Cloudflare. Check that you are logged in (npx wrangler login) and try again.`);
      process.exit(1);
    }
  }
  console.log('\nThe admin account is set up on Cloudflare. Redeploy the room server if it was already running.');
} else {
  console.log('\nTo use it on the live site later, run this again and answer y.');
}
console.log('Your password was not saved anywhere. Only a salted hash was.');
