import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import pkg from '../package.json' with { type: 'json' };

const verify = process.argv[2] === '--verify';
if (process.platform !== 'win32' || process.argv.length > (verify ? 4 : 2)) {
  throw Error('Windows: node installer/build.mjs [--verify [exe]]');
}
if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw Error('Expected a three-part package version');
const source = resolve(process.argv[3] ?? 'target/release/rustykick.exe');
const digest = createHash('sha256').update(readFileSync(source)).digest('hex');
const { SystemRoot, LOCALAPPDATA, MAKENSIS } = process.env;
const tauri = join(LOCALAPPDATA, 'tauri');
const nsis = MAKENSIS || join(tauri, 'NSIS-3.13', 'makensis.exe');
const framework = join(SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const buildId = randomUUID();
const work = resolve('target', `setup-${buildId}`);
const output = resolve('target', verify ? 'installer-check' : 'publish');
const setup = 'RustyKick-Setup.exe';
const run = (exe, args, env = process.env) => execFileSync(exe, args, {
  cwd: work, env, stdio: 'inherit', windowsHide: true, timeout: 90000,
});

mkdirSync(work, { recursive: true });
mkdirSync(output, { recursive: true });
try {
  // Only the build machine needs PowerShell. Embed a verified Microsoft bootstrapper
  // so a machine without WebView2 never has to find or run any scripts.
  run(join(SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), [
    '-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      $v = [Diagnostics.FileVersionInfo]::GetVersionInfo($env:APP_SOURCE)
      if ($v.FileVersion -ne '${pkg.version}' -and $v.FileVersion -ne '${pkg.version}.0') {
        throw "Rebuild the app: expected ${pkg.version}, got $($v.FileVersion)"
      }
      $bootstrap = 'MicrosoftEdgeWebview2Setup.exe'
      $cache = Join-Path $env:LOCALAPPDATA "tauri\\$bootstrap"
      if (Test-Path -LiteralPath $cache) { Copy-Item -LiteralPath $cache -Destination $bootstrap }
      else {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -UseBasicParsing -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $bootstrap -TimeoutSec 45
      }
      $sig = Get-AuthenticodeSignature -FilePath $bootstrap
      if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Microsoft Corporation') {
        throw 'WebView2 bootstrapper signature invalid'
      }
    `,
  ], { ...process.env, APP_SOURCE: source });

  run(nsis, ['/V2', '/INPUTCHARSET', 'UTF8', '/NOCD', `/DVERSION=${pkg.version}`,
    `/DSOURCE=${source}`, `/DICON=${resolve('src-tauri/icons/kickflex.ico')}`,
    ...(verify ? [`/DSANDBOX=${work}`, `/DTEST_ID=${buildId}`] : []), resolve('installer/payload.nsi')]);
  writeFileSync(join(work, 'Package.cs'), `
    [assembly: System.Reflection.AssemblyVersion("${pkg.version}.0")]
    [assembly: System.Reflection.AssemblyInformationalVersion("${pkg.version}")]
    static class Package {
        public const string Version = "${pkg.version}";
        public const string Digest = "${digest}";
        ${verify ? `public const string TestId = "${buildId}";` : ''}
    }
  `);
  run(join(framework, 'csc.exe'), [
    '/nologo', '/codepage:65001', '/platform:x64', '/optimize+', `/out:${setup}`,
    `/win32icon:${resolve('src-tauri/icons/kickflex.ico')}`,
    '/resource:payload.exe', '/resource:MicrosoftEdgeWebview2Setup.exe',
    `/resource:${resolve('src-tauri/icons/kickflex.png')},logo.png`,
    `/resource:${resolve('installer/Setup.xaml')},Setup.xaml`,
    ...['PresentationFramework', 'PresentationCore', 'WindowsBase'].map(name => `/r:${join(framework, 'WPF', name + '.dll')}`),
    '/r:System.Xaml.dll',
    ...(verify ? ['/target:exe', '/define:VERIFY', '/main:Verify', resolve('installer/Verify.cs')] : ['/target:winexe']),
    'Package.cs', resolve('installer/Setup.cs'), resolve('installer/Scene.cs'), resolve('installer/Install.cs'),
  ]);
  if (verify) {
    run(join(work, setup), [output]);
  } else {
    renameSync(join(work, setup), join(output, setup));
    console.log(`target/publish/${setup} (${pkg.version})`);
  }
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 4 });
}
