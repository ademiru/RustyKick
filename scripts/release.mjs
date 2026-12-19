import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../package.json' with { type: 'json' };

const repo = 'ademiru/RustyKick';
const { version } = pkg;
const run = (bin, ...args) => execFileSync(bin, args, { encoding: 'utf8' }).trim();
const gh = (...args) => run('gh', 'release', ...args, '-R', repo);
const tag = `v${version}`;
const latest = gh('view', '--json', 'tagName', '--jq', '.tagName');
if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) || tag.localeCompare(latest, 'en', {numeric:true}) <= 0) {
  throw Error(`Increase package.json version above ${latest} before publishing`);
}
const head = run('git', 'rev-parse', 'HEAD');
function checkSource() {
  const remote = run('git', 'ls-remote', `https://github.com/${repo}.git`, 'refs/heads/main').split(/\s/)[0];
  if (remote !== head || run('git', 'rev-parse', 'HEAD') !== head || run('git', 'status', '--porcelain', '--', '.', ':(exclude)design')) {
    throw Error('Publish a clean checkout of the current GitHub main commit');
  }
}
checkSource();
execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle'], {stdio:'inherit'});
execFileSync(process.execPath, ['installer/build.mjs'], {stdio:'inherit'});
checkSource();
const keyFile = join(process.env.LOCALAPPDATA, 'RustyKick-Publisher', 'signing.dpapi');
const der = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
  $ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security
  $key=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String([Console]::In.ReadToEnd()),$null,'CurrentUser')
  [Console]::OpenStandardOutput().Write($key,0,$key.Length)`], { input: readFileSync(keyFile) });
const key = createPrivateKey({key:der, type:'pkcs8', format:'der'});
der.fill(0);
const pub = createPublicKey(key);
if (pub.export({type:'spki',format:'der'}).subarray(-32).toString('hex') !== readFileSync('src-tauri/update.pub','utf8').trim()) {
  throw Error('This key does not match the updater public key');
}
const exe = 'target/publish/RustyKick.exe';
const legacy = 'target/publish/Kicik.exe';
const manifest = 'target/publish/update.json';
mkdirSync('target/publish', {recursive:true});
copyFileSync('target/release/rustykick.exe', exe);
// Existing clients pin both the asset name and the signed domain separator.
copyFileSync(exe, legacy);
const sha256 = createHash('sha256').update(readFileSync(exe)).digest('hex');
const message = Buffer.from(`Kicik/windows-x64\n${version}\n${sha256}`);
const signature = sign(null, message, key);
if (!verify(null, message, pub, signature)) throw Error('Signature verification failed');
writeFileSync(manifest, JSON.stringify({version, sha256, signature:signature.toString('hex')}) + '\n');
const setup = 'target/publish/RustyKick-Setup.exe';
const notes = process.argv.slice(2).join(' ') || 'Windows x64 · Kurulum: RustyKick-Setup.exe · Taşınabilir: RustyKick.exe';
const setupHash = createHash('sha256').update(readFileSync(setup)).digest('hex');
console.log(gh('create', tag, setup, exe, legacy, manifest, '--target', head, '--title', `RustyKick ${tag}`,
  '--notes', `${notes}\n\nSHA-256 · RustyKick-Setup.exe: \`${setupHash}\``, '--latest'));
