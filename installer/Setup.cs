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
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;

[assembly: AssemblyTitle("RustyKick Setup")]
[assembly: AssemblyProduct("RustyKick")]
[assembly: AssemblyCompany("RustyKick")]

sealed class Setup {
    internal readonly Window Window;
    internal Stage State { get; private set; }
    readonly Button primary, dismiss, minimize, language;
    readonly TextBlock heading, detail;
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
        var mark = Get<Image>("Mark");
        using (var logo = Install.Resource("logo.png")) {
            var bitmap = new BitmapImage();
            bitmap.BeginInit();
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.StreamSource = logo;
            bitmap.EndInit();
            mark.Source = Window.Icon = bitmap;
        }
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
        Window.Loaded += delegate {
            Enter(mark, 0);
            Enter(Get<StackPanel>("Body"), 65);
            Enter(Get<Grid>("Footer"), 110);
        };
        Render(Stage.Welcome);
    }

    static void Enter(FrameworkElement item, int delay) {
        bool motion = SystemParameters.ClientAreaAnimation;
        var duration = TimeSpan.FromMilliseconds(motion ? 360 : 140);
        var fade = new DoubleAnimation(0, 1, duration) {
            BeginTime = TimeSpan.FromMilliseconds(motion ? delay : 0),
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        item.Opacity = 0;
        item.BeginAnimation(UIElement.OpacityProperty, fade);
        if (!motion) return;
        var slide = new TranslateTransform(0, 10);
        item.RenderTransform = slide;
        var move = fade.Clone();
        move.From = 10;
        move.To = 0;
        slide.BeginAnimation(TranslateTransform.YProperty, move);
    }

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
        Window.Title = Text("RustyKick Setup", "RustyKick Kurulumu");
        Window.Language = XmlLanguage.GetLanguage(Text("en-US", "tr-TR"));
        Get<TextBlock>("Version").Text = "v" + Package.Version + "   ·   Windows x64";
        Get<TextBlock>("LanguageName").Text = Text("Türkçe", "English");
        AutomationProperties.SetName(language, Text("Türkçe", "English"));
        AutomationProperties.SetName(dismiss, Text("Close", "Kapat"));
        AutomationProperties.SetName(minimize, Text("Minimize", "Simge durumuna küçült"));
        dismiss.IsEnabled = !Busy;
        primary.Visibility = Busy ? Visibility.Collapsed : Visibility.Visible;
        Get<Grid>("Meter").Visibility = Busy ? Visibility.Visible : Visibility.Collapsed;
        if (Busy) {
            var fill = Get<Border>("Fill");
            int completed = (int)stage - (int)Stage.Checking;
            fill.Width = Get<Grid>("Footer").ActualWidth * completed / 5;
            heading.Text = Text("Installing RustyKick", "RustyKick kuruluyor");
        } else {
            heading.Text = Text("Setup couldn’t finish", "Kurulum tamamlanamadı");
            primary.Content = Text("Try again", "Tekrar dene");
        }
        switch (stage) {
            case Stage.Welcome:
                heading.Text = "RustyKick";
                detail.Text = Text("Setup adds shortcuts to your desktop and Start menu.", "Masaüstüne ve Başlat menüsüne kısayol eklenir.");
                primary.Content = File.Exists(Install.App) ? Text("Reinstall RustyKick", "RustyKick’i yeniden kur") : Text("Install RustyKick", "RustyKick’i kur");
                break;
            case Stage.Checking: detail.Text = Text("Checking your system…", "Sistem denetleniyor…"); break;
            case Stage.Runtime: detail.Text = Text("Downloading and installing Microsoft WebView2…", "Microsoft WebView2 indirilip kuruluyor…"); break;
            case Stage.Extracting: detail.Text = Text("Unpacking the setup files…", "Kurulum dosyaları açılıyor…"); break;
            case Stage.Installing: detail.Text = Text("Installing the app and creating shortcuts…", "Uygulama kuruluyor ve kısayollar oluşturuluyor…"); break;
            case Stage.Verifying: detail.Text = Text("Verifying the installed files…", "Kurulan dosyalar doğrulanıyor…"); break;
            case Stage.Ready:
                heading.Text = Text("RustyKick is ready", "RustyKick hazır");
                detail.Text = Text("Open it here or from your desktop or Start menu.", "Buradan, masaüstünden veya Başlat menüsünden açabilirsiniz.");
                primary.Content = Text("Open RustyKick", "RustyKick’i aç");
                break;
            case Stage.Locked:
                heading.Text = Text("Close RustyKick", "RustyKick’i kapatın");
                detail.Text = Text("The app is in use. Close it and try again.", "Uygulama kullanımda. Kapatıp yeniden deneyin.");
                break;
            case Stage.Busy: detail.Text = Text("Another setup is running. Wait for it to finish.", "Diğer kurulumun bitmesini bekleyin."); break;
            case Stage.Conflict: detail.Text = Text("Another app is using this folder. Move its files first.", "Bu klasörü başka bir uygulama kullanıyor. Önce dosyalarını taşıyın."); break;
            case Stage.Newer:
                heading.Text = Text("Newer version installed", "Daha yeni sürüm kurulu");
                detail.Text = Text("You can keep using your current version.", "Mevcut sürümü kullanmaya devam edebilirsiniz.");
                primary.Content = Text("Close", "Kapat");
                break;
            case Stage.RuntimeFailed: detail.Text = Text("Microsoft WebView2 couldn’t be installed. Check your internet connection and try again.", "Microsoft WebView2 kurulamadı. İnternet bağlantınızı kontrol edip yeniden deneyin."); break;
            case Stage.WriteFailed: detail.Text = Text("Check available disk space and folder permissions, then try again.", "Disk alanını ve klasör izinlerini kontrol edip yeniden deneyin."); break;
            case Stage.RegistrationFailed: detail.Text = Text("Windows couldn’t register the app or create shortcuts. Check folder permissions and try again.", "Uygulama kaydı veya kısayollar oluşturulamadı. Klasör izinlerini kontrol edip yeniden deneyin."); break;
            case Stage.Invalid: detail.Text = Text("File verification failed. Download a fresh copy of setup.", "Dosya doğrulanamadı. Kurulumu yeniden indirin."); break;
            case Stage.LaunchFailed:
                heading.Text = Text("Couldn’t open RustyKick", "RustyKick açılamadı");
                detail.Text = Text("Try again or open it from the Start menu.", "Yeniden deneyin veya Başlat menüsünden açın.");
                break;
        }
    }
}
