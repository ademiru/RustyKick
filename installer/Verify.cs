using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

// Compiled only with the isolated payload. Never launch the app or install WebView2.
static class Verify {
    const string Key = @"Software\RustyKick-Setup-Test-" + Package.TestId;
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Desktop = Path.Combine(Root, "Desktop", "KickFlex.lnk");
    static readonly string Start = Path.Combine(Root, "Start", "KickFlex.lnk");
    static readonly string Uninstaller = Path.Combine(Install.Folder, "Uninstall.exe");

    [STAThread]
    static int Main(string[] args) {
        if (args[0] == "--hold") {
            Console.ReadLine();
            return 0;
        }
        var app = new Application();
        var setup = new Setup();
        var window = setup.Window;
        window.ShowActivated = false;
        window.ContentRendered += async delegate {
            int result = 1;
            try {
                await Check(setup, args[0]);
                result = 0;
            } catch (Exception e) { Console.Error.WriteLine(e); }
            finally {
                Registry.CurrentUser.DeleteSubKeyTree(Key, false);
                app.Shutdown(result);
            }
        };
        return app.Run(window);
    }

    static void Assert(bool ok, string reason) {
        if (!ok) throw new InvalidOperationException(reason);
    }

    static void Capture(Setup setup, string path) {
        setup.Settle();
        var window = setup.Window;
        window.UpdateLayout();
        var capture = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight, 96, 96, PixelFormats.Pbgra32);
        capture.Render(window);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(capture));
        using (var file = File.Create(path)) encoder.Save(file);
    }

    static void CheckRegistration() {
        using (var entry = Registry.CurrentUser.OpenSubKey(Key)) {
            Assert(entry != null && (string)entry.GetValue("DisplayVersion") == Package.Version, "Version missing");
            Assert((string)entry.GetValue("UninstallString") == "\"" + Uninstaller + "\"", "Invalid uninstall command");
        }
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        foreach (var link in new[] { Start, Desktop })
            Assert(File.Exists(link) && shell.CreateShortcut(link).TargetPath == Install.App, "Broken shortcut: " + link);
    }

    static async Task Check(Setup setup, string output) {
        Directory.CreateDirectory(Path.GetDirectoryName(Desktop));
        Directory.CreateDirectory(Path.GetDirectoryName(Start));
        await Task.Delay(550); // Inspect the settled, live WPF window after its entrance.
        var window = setup.Window;
        Capture(setup, Path.Combine(output, "welcome.png"));
        ((Button)window.FindName("LanguageSwitch")).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        Capture(setup, Path.Combine(output, "turkish.png"));
        await setup.Act();
        Assert(setup.State == Stage.Ready, "Install: " + setup.State);
        Capture(setup, Path.Combine(output, "installed.png"));
        CheckRegistration();
        var unrelated = Path.Combine(Install.Folder, "personal.txt");
        File.WriteAllText(unrelated, "keep");
        // Run the uninstaller from a copy, as NSIS normally does asynchronously.
        var remove = Path.Combine(Root, "remove.exe");
        File.Copy(Uninstaller, remove);
        var args = "/S _?=" + Install.Folder;
        // Exercise a real mapped, running image without ever starting a user profile.
        File.Copy(typeof(Verify).Assembly.Location, Install.App, true);
        var repair = new Setup();
        repair.Window.ShowActivated = false;
        repair.Window.Show();
        await Task.Delay(550);
        using (var child = Process.Start(new ProcessStartInfo(Install.App, "--hold") {
            UseShellExecute = false, RedirectStandardInput = true, CreateNoWindow = true
        })) {
            try {
                await repair.Act();
                Assert(repair.State == Stage.Locked, "In-use install: " + repair.State);
                Assert(Install.Run(remove, args) == 11, "In-use uninstall should be blocked");
                Assert(!child.HasExited, "Setup terminated the running app");
                CheckRegistration();
                Capture(repair, Path.Combine(output, "locked.png"));
            } finally {
                child.StandardInput.Close();
                Assert(child.WaitForExit(5000), "Isolated process did not exit");
            }
        }
        File.Delete(Start);
        File.Delete(Desktop);
        await repair.Act();
        Assert(repair.State == Stage.Ready, "Reinstall: " + repair.State);
        repair.Window.Close();
        CheckRegistration();
        // Links that belong to another copy stay; the installed app's own go.
        const string Links = Key + @"\kickflex";
        using (var command = Registry.CurrentUser.CreateSubKey(Links + @"\shell\open\command"))
            command.SetValue("", "\"" + Install.App + "\" \"%1\"");
        Assert(Install.Run(remove, args) == 0, "Uninstall failed");
        Assert(!File.Exists(Install.App) && !File.Exists(Uninstaller), "Files left installed");
        Assert(!File.Exists(Start) && !File.Exists(Desktop), "Shortcuts left installed");
        Assert(Registry.CurrentUser.OpenSubKey(Key) == null, "Uninstall entry left behind");
        Assert(File.ReadAllText(unrelated) == "keep", "Unrelated file removed");
        Console.WriteLine("OK: install, locked install/uninstall, reinstall, shortcuts, registry, uninstall, unrelated data retained.");
        Console.WriteLine("WPF screenshots: " + output);
    }
}
