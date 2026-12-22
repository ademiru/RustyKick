using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using Microsoft.Win32;

enum Stage {
    Welcome, Checking, Runtime, Extracting, Installing, Verifying, Ready,
    Busy, Locked, Conflict, Newer, RuntimeFailed, WriteFailed, RegistrationFailed, Invalid, LaunchFailed
}

static class Install {
#if VERIFY
    static readonly string Local = AppDomain.CurrentDomain.BaseDirectory;
#else
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
#endif
    internal static readonly string Folder = Path.Combine(Local, "Programs", "RustyKick");
    internal static readonly string App = Path.Combine(Folder, "RustyKick.exe");

    internal static Stream Resource(string name) {
        return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
    }

    static void Extract(string file) {
        using (var input = Resource(Path.GetFileName(file)))
        using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            input.CopyTo(output);
    }

    static bool HasRuntime() {
        const string key = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach (var root in new[] { @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\", @"HKEY_CURRENT_USER\Software\" }) {
            Version v;
            if (Version.TryParse(Registry.GetValue(root + key, "pv", null) as string, out v) && v.Major > 0)
                return true;
        }
        return false;
    }

    internal static int Run(string file, string args) {
        using (var process = Process.Start(new ProcessStartInfo(file, args) {
            UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(file)
        })) {
            process.WaitForExit();
            return process.ExitCode;
        }
    }

    static bool MatchesPackage(Stream file) {
        using (var hash = SHA256.Create()) {
            string value = BitConverter.ToString(hash.ComputeHash(file)).Replace("-", "");
            return String.Equals(value, Package.Digest, StringComparison.OrdinalIgnoreCase);
        }
    }

    // Installs from before the rename carry the old product name.
    static bool Ours(string product) { return product == "KickFlex" || product == "RustyKick"; }

    static Stage CheckDestination() {
        var uninstaller = Path.Combine(Folder, "Uninstall.exe");
        if (File.Exists(uninstaller) && !Ours(FileVersionInfo.GetVersionInfo(uninstaller).ProductName))
            return Stage.Conflict;
        if (File.Exists(App)) {
            var info = FileVersionInfo.GetVersionInfo(App);
            try {
                using (var file = File.Open(App, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) {
                    if (!Ours(info.ProductName) && !MatchesPackage(file)) return Stage.Conflict;
                }
            } catch (IOException) { return Stage.Locked; }
            var installed = new Version(info.FileMajorPart, info.FileMinorPart, info.FileBuildPart);
            if (installed > new Version(Package.Version)) return Stage.Newer;
        }
        return Stage.Checking;
    }

    internal static Stage Apply(Action<Stage> report) {
        var work = Path.Combine(Path.GetTempPath(), "RustyKick-" + Guid.NewGuid().ToString("N"));
        var failure = Stage.WriteFailed;
        try {
            var check = CheckDestination();
            if (check != Stage.Checking) return check;
            Directory.CreateDirectory(work);
            if (!HasRuntime()) {
#if VERIFY
                // Never install a system dependency during isolated verification.
                return Stage.RuntimeFailed;
#else
                report(Stage.Runtime);
                failure = Stage.RuntimeFailed;
                var bootstrap = Path.Combine(work, "MicrosoftEdgeWebview2Setup.exe");
                Extract(bootstrap);
                Run(bootstrap, "/silent /install");
                if (!HasRuntime()) return Stage.RuntimeFailed;
                failure = Stage.WriteFailed;
#endif
            }
            report(Stage.Extracting);
            var payload = Path.Combine(work, "payload.exe");
            Extract(payload);
            report(Stage.Installing);
            switch (Run(payload, "/S")) {
                case 0: break;
                case 10: return Stage.Busy;
                case 11: return Stage.Locked;
                case 13: return Stage.RegistrationFailed;
                default: return Stage.WriteFailed;
            }
            report(Stage.Verifying);
            using (var file = File.OpenRead(App))
                return MatchesPackage(file) ? Stage.Ready : Stage.Invalid;
        } catch (UnauthorizedAccessException) { return failure; }
          catch (IOException) { return failure; }
          catch (Win32Exception) { return failure; }
        finally {
            // A transient scanner lock on temporary files must not mask the install result.
            try { if (Directory.Exists(work)) Directory.Delete(work, true); }
            catch (IOException e) { Trace.WriteLine(e); }
            catch (UnauthorizedAccessException e) { Trace.WriteLine(e); }
        }
    }
}
