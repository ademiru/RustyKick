using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

[assembly: AssemblyTitle("KickFlex Setup")]
[assembly: AssemblyProduct("KickFlex")]
[assembly: AssemblyCompany("KickFlex")]

sealed class Setup {
    internal readonly Window Window;
    internal Stage State { get; private set; }
    readonly Button primary, dismiss, minimize, language;
    readonly TextBlock heading, detail;
    readonly Button[] hits;
    readonly Scene scene = new Scene { Still = !SystemParameters.ClientAreaAnimation };
    readonly WriteableBitmap picture = new WriteableBitmap(Scene.W, Scene.H, 96, 96, PixelFormats.Bgra32, null);
    bool turkish;
    bool Busy { get { return State >= Stage.Checking && State <= Stage.Verifying; } }

    [STAThread]
    static void Main() {
        var app = new Application();
        app.Run(new Setup().Window);
    }

    T Get<T>(string name) where T : FrameworkElement { return (T)Window.FindName(name); }
    string Text(string en, string tr) { return turkish ? tr : en; }

    internal Setup() {
        using (var xaml = Install.Resource("Setup.xaml")) Window = (Window)XamlReader.Load(xaml);
        using (var logo = Install.Resource("logo.png")) {
            var bitmap = new BitmapImage();
            bitmap.BeginInit();
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.StreamSource = logo;
            bitmap.EndInit();
            Window.Icon = bitmap;
        }
        Get<Image>("Picture").Source = picture;
        primary = Get<Button>("Primary");
        dismiss = Get<Button>("Dismiss");
        minimize = Get<Button>("Minimize");
        language = Get<Button>("LanguageSwitch");
        heading = Get<TextBlock>("Heading");
        detail = Get<TextBlock>("Detail");
        language.Click += delegate { turkish = !turkish; Render(State); };
        minimize.Click += delegate { Window.WindowState = WindowState.Minimized; };
        dismiss.Click += delegate { Window.Close(); };
        primary.Click += async delegate { await Act(); };
        Window.Closing += (s, e) => e.Cancel = Busy;
        Window.KeyDown += (s, e) => { if (e.Key == Key.Escape) Window.Close(); };
        Window.MouseLeftButtonDown += (s, e) => { if (e.LeftButton == MouseButtonState.Pressed) Window.DragMove(); };
        hits = new[] { primary, language, minimize, dismiss };
        for (int i = 0; i < hits.Length; i++) {
            var place = Scene.Hits[i];
            hits[i].Margin = new Thickness(place[0] * 3, place[1] * 3, 0, 0);
            hits[i].Width = place[2] * 3;
            hits[i].Height = place[3] * 3;
        }
        Window.SourceInitialized += delegate { FitPixels(); };
        var beat = new DispatcherTimer(DispatcherPriority.Render) { Interval = TimeSpan.FromMilliseconds(80) };
        beat.Tick += delegate { Paint(); };
        Window.Loaded += delegate { beat.Start(); };
        Window.Closed += delegate { beat.Stop(); };
        Render(Stage.Welcome);
    }

    /// <summary>Makes every picture pixel the same whole number of screen pixels, whatever Windows' scaling is.</summary>
    void FitPixels() {
        double dpi = PresentationSource.FromVisual(Window).CompositionTarget.TransformToDevice.M11;
        double size = Math.Max(2, Math.Round(3 * dpi)) / dpi / 3;
        Get<Grid>("Stage").LayoutTransform = new ScaleTransform(size, size);
    }

    /// <summary>One frame: the pointer and the keyboard are read here, so the picture is all there is to draw.</summary>
    void Paint() {
        scene.Hot = scene.Down = scene.Focus = -1;
        for (int i = 0; i < hits.Length; i++) {
            if (!hits[i].IsVisible || !hits[i].IsEnabled) continue;
            if (hits[i].IsMouseOver) scene.Hot = i;
            if (hits[i].IsPressed) scene.Down = i;
            if (hits[i].IsKeyboardFocused && InputManager.Current.MostRecentInputDevice is KeyboardDevice) scene.Focus = i;
        }
        scene.Advance();
        picture.WritePixels(new Int32Rect(0, 0, Scene.W, Scene.H), scene.Pixels, Scene.W * 4, 0);
    }

    /// <summary>The whole room at once, for a picture of a settled window.</summary>
    internal void Settle() { while (scene.Level < scene.Goal) Paint(); for (int i = 0; i < 24; i++) Paint(); }

    internal async Task Act() {
        if (Busy) return;
        if (State == Stage.Newer) { Window.Close(); return; }
        if (State == Stage.Ready || State == Stage.LaunchFailed) {
            try {
                using (Process.Start(new ProcessStartInfo(Install.App) {
                    UseShellExecute = false, WorkingDirectory = Install.Folder
                })) Window.Close();
            } catch (Win32Exception) { Render(Stage.LaunchFailed); }
            return;
        }
        Render(Stage.Checking);
        var result = await Task.Run(() => Install.Apply(stage => Window.Dispatcher.Invoke(() => Render(stage))));
        Render(result);
    }

    void Render(Stage stage) {
        State = stage;
        Window.Title = Text("KickFlex Setup", "KickFlex Kurulumu");
        Window.Language = XmlLanguage.GetLanguage(Text("en-US", "tr-TR"));
        scene.Version = "V" + Package.Version;
        scene.Language = Text("TR", "EN");
        scene.Turkish = turkish;
        scene.Busy = Busy;
        AutomationProperties.SetName(language, Text("Türkçe", "English"));
        AutomationProperties.SetName(dismiss, Text("Close", "Kapat"));
        AutomationProperties.SetName(minimize, Text("Minimize", "Simge durumuna küçült"));
        dismiss.IsEnabled = !Busy;
        primary.Visibility = Busy ? Visibility.Collapsed : Visibility.Visible;
        scene.Failed = stage > Stage.Ready;
        // A missing runtime is one more thing to fetch, not a further step.
        scene.Goal = stage == Stage.Ready ? 5 : stage == Stage.Verifying ? 4 : stage == Stage.Installing ? 3
            : stage == Stage.Extracting ? 2 : Busy ? 1 : 0;
        if (Busy) heading.Text = Text("Installing KickFlex", "KickFlex kuruluyor");
        else {
            heading.Text = Text("Setup stopped", "Kurulamadı");
            primary.Content = Text("Try again", "Tekrar dene");
        }
        switch (stage) {
            case Stage.Welcome:
                heading.Text = "KickFlex";
                detail.Text = Text("Setup adds shortcuts to your desktop and Start menu.", "Masaüstüne ve Başlat menüsüne kısayol eklenir.");
                primary.Content = File.Exists(Install.App) ? Text("Reinstall", "Yeniden kur") : Text("Install", "Kur");
                break;
            case Stage.Checking: detail.Text = Text("Checking your system…", "Sistem denetleniyor…"); break;
            case Stage.Runtime: detail.Text = Text("Downloading and installing Microsoft WebView2…", "Microsoft WebView2 indirilip kuruluyor…"); break;
            case Stage.Extracting: detail.Text = Text("Unpacking the setup files…", "Kurulum dosyaları açılıyor…"); break;
            case Stage.Installing: detail.Text = Text("Installing the app and creating shortcuts…", "Uygulama kuruluyor ve kısayollar oluşturuluyor…"); break;
            case Stage.Verifying: detail.Text = Text("Verifying the installed files…", "Kurulan dosyalar doğrulanıyor…"); break;
            case Stage.Ready:
                heading.Text = Text("KickFlex is ready", "KickFlex hazır");
                detail.Text = Text("Open it here or from your desktop or Start menu.", "Buradan, masaüstünden veya Başlat menüsünden açabilirsin.");
                primary.Content = Text("Open KickFlex", "KickFlex’i aç");
                break;
            case Stage.Locked:
                heading.Text = Text("Close KickFlex", "KickFlex’i kapat");
                detail.Text = Text("The app is in use. Close it and try again.", "Uygulama kullanımda. Kapatıp yeniden dene.");
                break;
            case Stage.Busy: detail.Text = Text("Another setup is running. Wait for it to finish.", "Diğer kurulumun bitmesini bekle."); break;
            case Stage.Conflict: detail.Text = Text("Another app is using this folder. Move its files first.", "Bu klasörü başka bir uygulama kullanıyor. Önce dosyalarını taşı."); break;
            case Stage.Newer:
                heading.Text = Text("Already newer", "Daha yenisi kurulu");
                detail.Text = Text("You can keep using your current version.", "Mevcut sürümü kullanmaya devam edebilirsin.");
                primary.Content = Text("Close", "Kapat");
                break;
            case Stage.RuntimeFailed: detail.Text = Text("Microsoft WebView2 couldn’t be installed. Check your internet connection and try again.", "Microsoft WebView2 kurulamadı. İnternet bağlantını kontrol edip yeniden dene."); break;
            case Stage.WriteFailed: detail.Text = Text("Check available disk space and folder permissions, then try again.", "Disk alanını ve klasör izinlerini kontrol edip yeniden dene."); break;
            case Stage.RegistrationFailed: detail.Text = Text("Windows couldn’t register the app or create shortcuts. Check folder permissions and try again.", "Uygulama kaydı veya kısayollar oluşturulamadı. Klasör izinlerini kontrol edip yeniden dene."); break;
            case Stage.Invalid: detail.Text = Text("File verification failed. Download a fresh copy of setup.", "Dosya doğrulanamadı. Kurulumu yeniden indir."); break;
            case Stage.LaunchFailed:
                heading.Text = Text("Couldn’t open it", "Açılamadı");
                detail.Text = Text("Try again or open it from the Start menu.", "Yeniden dene veya Başlat menüsünden aç.");
                break;
        }
        AutomationProperties.SetName(primary, (string)primary.Content);
        var culture = System.Globalization.CultureInfo.GetCultureInfo(Text("en-US", "tr-TR"));
        scene.Heading = Capitals(heading.Text, culture);
        scene.Action = Capitals((string)primary.Content, culture);
    }

    // The name keeps its own letters in Turkish: KICKFLEX, not KİCKFLEX.
    static string Capitals(string text, System.Globalization.CultureInfo culture) {
        return text.Replace("KickFlex", "KICKFLEX").Replace('’', '\'').ToUpper(culture);
    }
}
