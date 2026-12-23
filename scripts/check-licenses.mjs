// Licence gate for everything the app ships (production dependency tree) — no packages.
// Rule (CLAUDE.md §3): MIT or ISC only; named exceptions need an owner decision and a notice in
// THIRD_PARTY_NOTICES.md. Dev tools (vite, typescript, vitest…) are not shipped and are not checked.
// Usage: npm run licenses
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set(['MIT', 'ISC']);
/** Owner-approved exceptions: package → licence (see CLAUDE.md §3). */
const EXCEPTIONS = { 'd3-ease': 'BSD-3-Clause' };

const tree = JSON.parse(execSync('npm ls --omit=dev --all --json', { encoding: 'utf8', maxBuffer: 1e8 }));
const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
const seen = new Map();

(function walk(deps, via) {
  for (const [name, dep] of Object.entries(deps ?? {})) {
    // Optional peers that are not installed show up without a version: nothing is shipped.
    if (!dep.version) continue;
    const key = `${name}@${dep.version}`;
    if (seen.has(key)) continue;
    let license = '';
    try {
      const pkg = JSON.parse(readFileSync(join('node_modules', name, 'package.json'), 'utf8'));
      license = typeof pkg.license === 'string' ? pkg.license : JSON.stringify(pkg.license ?? pkg.licenses ?? '');
    } catch {
      license = '(package.json not readable)';
    }
    seen.set(key, { name, license, via });
    walk(dep.dependencies, via ?? name);
  }
})(tree.dependencies, null);

const problems = [];
const counts = {};
for (const { name, license, via } of seen.values()) {
  counts[license || '(none)'] = (counts[license || '(none)'] ?? 0) + 1;
  if (ALLOWED.has(license)) continue;
  const where = via ? ` (via ${via})` : '';
  if (EXCEPTIONS[name] === license) {
    if (!notices.includes(`## ${name}`)) problems.push(`${name}: approved exception, but its notice section is missing from THIRD_PARTY_NOTICES.md`);
    continue;
  }
  problems.push(`${name}${where}: ${license || 'no licence field'} — not MIT/ISC and not an approved exception`);
}

console.log(`Production packages: ${seen.size} — ${Object.entries(counts).map(([l, n]) => `${n} ${l}`).join(', ')}`);
if (problems.length) {
  console.error(`\nLicence check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Licence check passed (MIT/ISC + approved exceptions with notices).');
