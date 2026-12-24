# <img src="src-tauri/icons/kickflex.png" width="40" height="40" align="absmiddle" alt=""> KickFlex

[English](README.md) · **Türkçe**

KickFlex, [Kick](https://kick.com) izlemek için bir Windows masaüstü uygulamasıdır. Yayınlar, sohbet, klipler ve geçmiş yayınlar tek ve hızlı bir pencerededir. Sitede olmayan araçlar da vardır: çoklu izleme, kayıt, yayıncı masası ve izleme süresi takibi.

İzlemek ve sohbeti okumak için hesap gerekmez. KickFlex bağımsız bir projedir, Kick'in resmî uygulaması değildir.

![KickFlex'te canlı bir kanal: yayın, kanal düğmeleri ve sohbet](docs/images/watch.tr.webp)

## İndir

| | |
| --- | --- |
| **[Kurulum](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick-Setup.exe)** | Önerilen. Yalnızca sizin Windows hesabınıza kurulur; masaüstü ve Başlat menüsü kısayolu ekler. |
| **[Taşınabilir](https://github.com/ademiru/kickflex/releases/latest/download/RustyKick.exe)** | Tek dosya. Kendini güncelleyebilmesi için yazma izniniz olan bir klasörde tutun. |

64 bit Windows ve [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gerekir. Dosyalar hâlâ projenin eski adı olan RustyKick'i taşır. [Sürüm sayfasındaki](https://github.com/ademiru/kickflex/releases/latest) `Kicik.exe` ve `update.json` güncelleyici içindir, indirmeniz gerekmez.

Dosyalarda Windows kod imzalama sertifikası yoktur; bu yüzden ilk açılışta SmartScreen uyarabilir. Dosyayı bu sayfadan indirdiyseniz **Ek bilgi → Yine de çalıştır** seçeneğini kullanın.

Arayüz İngilizce açılır. Türkçe için **Settings → Appearance → Language → Türkçe → Apply and reload** yolunu izleyin.

## Neler yapabilirsiniz

### İzleme

- Canlı yayını o andan ya da **baştan** izleyin.
- Gezinirken yayını mini oynatıcıda sürdürün veya görüntüyü diğer programların üstünde yüzdürün.
- Canlı yayını kaydedin, geçmiş yayın ve klip indirin, o anki kareyi PNG olarak saklayın.
- Geçmiş yayınlara kaldığınız yerden, o günkü sohbet videoyla eşzamanlı akarak devam edin.

### Yayın bulma

![KickFlex ana sayfası: öne çıkan yayın ve canlı kanallar](docs/images/home.tr.webp)

- `Ctrl+K` ile kanala, kategoriye veya komuta atlayın.
- Dile, izleyici sayısına, yayın süresine ya da başlıktaki kelimelere göre filtreleyin.
- Ana sayfada küçük kanalların kendi bölümü vardır; bütün bölümlerin sırasını değiştirebilirsiniz.

### Aynı anda birkaç yayın

![Çoklu izlemede birlikte oynayan dört yayın](docs/images/multiview.tr.webp)

Çoklu izleme altı yayına kadar oynatır. Bir görüntüye tıklayınca sesi ve sohbeti ona geçer.

### Sohbet

- Her kanal için **isim renginizi ve rozetlerinizi** seçin, mesajları yanıtlayın, yazarken `@isim` ve `:emote` tamamlayın.
- Kelimeleri ve kullanıcıları vurgulayın ya da gizleyin; yazı boyutunu, satır aralığını ve rozet çerçevelerini ayarlayın.
- Moderatörler tek tıkla siler, susturur, yasaklar ve **Geri al** ile döner. Bilinen `/` komutları da çalışır.

### Kendi yayınınız

![Sohbet, yayın görüntüsü ve sohbet istatistikleriyle yayıncı modu](docs/images/streamer.tr.webp)

Yayıncı modu pencereyi bir masaya çevirir: büyük kutucuklu mesajlar, şarkı istekleri, ödül talepleri, paylaşılan bağlantılar, takip, abonelik ve baskınlar, moderasyon ve sohbet istatistikleri. Başlığı ve kategoriyi Kick'i açmadan değiştirin. Panelleri istediğiniz gibi dizin. Sıra, uygulama yeniden açılınca kaybolmaz.

### Ödüller

Giriş yaptığınızda Kick seviyenizi, XP'nizi, izleme serinizi, sandıklarınızı, drop'ları ve kanal puanınızı görürsünüz. Hangi sürenin sayılacağına yalnızca Kick karar verir; KickFlex gerçekten oynayan süreyi bildirir.

Bütün özellikler ve ayarlar **[kullanım kılavuzunda](docs/GUIDE.tr.md)** anlatılır.

## Başlıca kısayollar

| Tuş | İşlev |
| --- | --- |
| `Ctrl+K` | Arama ve komutlar |
| `Boşluk` | Oynat veya duraklat |
| `←` `→` | 10 saniye sar |
| `T` / `F` | Sinema modu / tam ekran |
| `P` | Görüntüyü diğer programların üstünde yüzdür |
| `C` | Sohbeti göster veya gizle |
| `M` | Sesi kapat |
| `S` | O anki kareyi kaydet |

[Tüm kısayollar](docs/GUIDE.tr.md#klavye-kısayolları)

## Gizlilik

- Kick oturumunuz Windows Kimlik Bilgisi Yöneticisi'nde saklanır. Giriş çerezleri bilgisayarınızda, tarayıcınızdan ayrı bir profilde kalır. **Çıkış yap** ikisini de siler.
- Geçmiş, aramalar ve ayarlar bilgisayarınızda kalır.
- KickFlex, Kick'e ve güncellemeler için GitHub'a bağlanır. Yayıncı modunda istenen şarkıların adını YouTube, Spotify veya SoundCloud'a sorar. İsteğe bağlı güvenli DNS ayarı Cloudflare ve Google'ı kullanır.

## Güncellemeler

Yeni sürümler arka planda iner. Hemen geçmek için üst çubuktaki **Güncelle** düğmesine basın ya da uygulamayı kapatın; çıkışta kurulur. Her güncelleme kurulmadan önce Ed25519 imzasıyla doğrulanır.

## Geliştirme

[React ve TypeScript arayüzü](src/) WebView2'de çalışır; [Tauri 2 uygulaması](src-tauri/) onu Kick ile konuşan [Rust kitaplığına](crates/kick-core/) bağlar.

Windows x64, Node.js 24, kararlı Rust MSVC araç zinciri, Visual Studio C++ Build Tools ve Windows SDK gerekir.

```powershell
npm ci
npm run tauri dev
```

Testler ve taşınabilir derleme (`target/release/rustykick.exe`):

```powershell
node --test "tests/*.test.ts"
cargo test --workspace
npm run tauri build -- --no-bundle
```

Ayrıca bakın: [komut ve olay sözleşmesi](docs/CONTRACT.md), [tasarım kuralları](docs/DESIGN.md), [sürüm yayımlama](docs/RELEASING.md) (İngilizce).
