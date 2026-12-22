# <img src="src-tauri/icons/kickflex.png" width="40" height="40" align="absmiddle" alt=""> KickFlex

[English](README.md) · **Türkçe**

KickFlex, Windows için bağımsız bir Kick masaüstü istemcisidir. Canlı yayınları, geçmiş yayınları ve klipleri izlemek ya da sohbeti okumak için giriş yapmanız gerekmez. Kanal takip etmek ve mesaj göndermek için Kick hesabınızı kullanabilirsiniz. KickFlex, Kick’in resmî uygulaması değildir.

## Kurulum

Windows x64 ve [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gerekir. [GitHub sürümleri](https://github.com/ademiru/RustyKick/releases) sayfasında son sürümün **Assets** bölümünden bir dosya seçin:

- [Kurulum paketini indir](https://github.com/ademiru/RustyKick/releases/latest/download/RustyKick-Setup.exe) — `RustyKick-Setup.exe` uygulamayı yalnızca sizin Windows hesabınız için `%LOCALAPPDATA%\Programs\RustyKick` klasörüne kurar.
- [Taşınabilir sürümü indir](https://github.com/ademiru/RustyKick/releases/latest/download/RustyKick.exe) — `RustyKick.exe` kurulum gerektirmez. Otomatik güncellemenin çalışması için dosyayı yazma izniniz olan bir klasöre kaydedin ve oradan çalıştırın.

`update.json` sürüm bilgisini taşır. `Kicik.exe` önceki sürümlerin güncellenebilmesi için sunulan aynı uygulamadır. Bu iki dosyayı ayrıca indirmeniz gerekmez.

## İlk kullanım

Arayüz ilk açılışta İngilizcedir. Türkçeye geçmek için üst çubuktan **Settings → Appearance → Language → Türkçe** yolunu izleyip **Apply and reload** düğmesine basın. Dil değişikliği arayüzü yeniden yükler ve oynatmayı durdurur.

**Ayarlar → Görünüm → Tema** bölümünden **Kick** yeşili (varsayılan), **OLED** veya kahverengi ve bakır tonlarındaki **Pas** temasını seçin. Seçiminiz bu cihazda saklanır. Tema, videonun renklerini değiştirmez.

`Ctrl+K` ile bir kanal veya kategori arayın. Canlı yayınları dile, izleyici sayısına, yayın süresine ve başlıktaki kelimelere göre filtreleyebilirsiniz. Başka bir sayfaya geçtiğinizde yayın mini oynatıcıda devam eder.

- **Ayarlar → Görünüm:** kanaldan ayrılınca yayını durdurmak için mini oynatıcıyı kapatın. Sessiz saatler, uygulama içi canlı bildirimlerini ve bahsetme seslerini susturur. Başlangıç ve bitiş aynıysa tüm gün sessizdir. **Bildirimi dene** her zaman çalışır.
- **Ayarlar → Yayın → Bağlantı:** Kick ve son canlı video sunucusu için sistem DNS’i ile güvenli DNS’i karşılaştırın. Test veya güvenli DNS açıkken sunucu adları önce Cloudflare’a, gerekirse Google’a gönderilir. İkisi de yanıt vermezse normal sorgular sistem DNS’ine döner. Tercih yalnızca KickFlex’in yeni API, sohbet ve canlı yayın bağlantıları içindir. Windows, giriş sayfası ve doğrudan WebView indirmeleri değişmez.
- Yayın bittiğinde Kick aynı yayının kaydını yaklaşık beş dakika içinde erişime açarsa **Kaydı izle** görünür. Kayıt bulunamazsa başka bir yayın açılmaz.
- Geçmiş yayınlarda **Sohbet tekrarı** oynatma ve sarma konumunu izler. Yukarı kaydırıp okuduktan sonra **Videoyla eşitle** ile geri dönün. Bu görünüm salt okunurdur ve Kick’in arşivlediği mesajlarla sınırlıdır.

**İzleme süresi ve ödüller:** Giriş yaptıysanız KickFlex'in kendi oynatıcısında canlı yayın izlemek, kick.com'daki gibi [Kick seviye XP'si](https://help.kick.com/en/articles/15332522-level-badges) kazandırır: oynatıcı, yayın oynarken bunu Kick'e bildirir; duraklattığınızda veya çıktığınızda bildirim durur. Kanal sayfasında **Seviye XP'si kazanılıyor** yazar, üst çubuktaki seviye rozeti parlar ve iki dakikada bir yenilenir. Kick yaklaşık iki dakikada 4 XP verir. [Kanal puanı](https://help.kick.com/en/articles/10709188-guide-to-channel-points) da aynı şekilde birikir (beş dakikada yaklaşık 20). Kanal sayfası ayrıca ne zamandır takip ettiğini, aboneliğini ve o kanalda hediye ettiğin abonelikleri gösterir. Kanal puanına tıklayıp yayıncının ödüllerini alabilirsin.

**Ödüller** (yan menüde) Kick seviyeni ve KickFlex'in senin için tuttuğu saatlik XP grafiğini, izleme serini, günlük, haftalık ve etkinlik sandıklarını (uygulamada, Kick'in kendi çarkıyla açılır), drop'ları ilerlemeleri ve alma düğmeleriyle, ve koleksiyonunu tek sayfada toplar. Alınacak bir şey olduğunda yan menüde sayı çıkar.

- Yayın takılıyorsa **Ayarlar → Yayın → Canlı gecikmesi** altında **Dengeli** veya **Kararlı** seçeneğini deneyin.
- Sinema modunda sohbeti videonun yanında ya da üzerinde gösterebilirsiniz. **Ayarlar → Filtreler** bölümünden belirli kelimeleri ve kullanıcıları vurgulayabilir veya gizleyebilirsiniz.
- **Son izlenenler** bölümünden geçmiş yayınlara kaldığınız yerden devam edebilirsiniz.
- Canlı yayın kayıtları, indirilen geçmiş yayınlar ve klipler `Videolar\KickFlex` klasörüne, ekran görüntüleri ise `Resimler\KickFlex` klasörüne kaydedilir.

Ana sayfada filtrelerinize uyan, en fazla 100 izleyicili küçük kanallar ayrı gösterilir. Ücretsiz takip, ücretli abonelik ve hediye abonelik farklıdır. **Abonelikleri yönet** ücretli abonelikler için Kick'i açar. Takipten çıkmak ödemeyi iptal etmez.

**Düzen ve önizleme:** Ana sayfadaki sıralama düğmesiyle bölümleri, sol menüdeki tutamaçlarla sabitlenen kanalları taşıyın. Tutamaçlarda ↑ ve ↓ tuşları da çalışır. Sohbetin veya kenar çubuğunun kenarını sürükleyin; çift tıklayarak genişliği sıfırlayın. **Görünüm** bölümünden dar menüyü seçebilir ve sessiz yayın önizlemelerini kapatabilirsiniz.

Zaman çubuğunun üzerine gelince kayıtlarda ve kliplerde ilgili kare, canlı yayında ise yakın zamanda izlediğiniz kısımlardan örnekler görünür. **Yayın → Ortam aydınlatması** videodan renk alır ve varsayılan olarak kapalıdır.

### Klavye kısayolları

- `Ctrl+K` veya `/` aramayı açar. `Alt+←` ve `Alt+→` sayfalar arasında gezinir. `F5` sayfayı yeniler.
- `Ctrl+,` ayarları açar. Sohbet kutusunda `Ctrl+E` favori emote’ları açar. Emote düğmesine sağ tıklamak da aynı işi yapar.
- Bir kanala orta tıklayın ya da `Ctrl` ile tıklayın; arka planda yeni sekmede açılır. `Ctrl+T` sekme açar, `Ctrl+W` kapatır, `Ctrl+Tab` sonrakine geçer, `Ctrl+1`–`9` seçer. Yalnızca bulunduğunuz sekme oynar.
- **Çoklu izleme** altı yayına kadar aynı anda oynatır. Görüntüye tıklayınca (ya da `1`–`6`) ses ve sohbet ona geçer; diğerlerinin sesini kendi çubuğundan açabilirsiniz. `F` tam ekran yapar. Sohbet başlığındaki bölme düğmesi ilkinin altında ikinci bir sohbet açar.
- Çoklu izlemede **XP** düğmesi, hangisini dinlerseniz dinleyin Kick XP'sinin kazanılacağı yayını seçer. Kick aynı anda tek yayını sayar. Seçtiğiniz yayın kapanırsa dönene kadar yerine bir başkası geçer.
- `Boşluk` veya `K` oynatır ya da duraklatır. `M` sesi kapatır veya açar.
- `←` ve `→` 10 saniye, `Shift` ile 1 saniye geri veya ileri sarar. Videonun ilerleme çubuğu üzerinde tekerlek 5 saniye (`Shift` ile 1 saniye) sarar. Canlı yayında yalnızca oynatıcıda hâlâ erişilebilen bölüme dönebilirsiniz.
- `T` sinema modunu, `F` tam ekranı açıp kapatır. Bu modlarda `↑` ve `↓` sesi ayarlar. `Esc` geçerli moddan çıkar.
- `C` sohbeti açıp kapatır. `S` videonun o anki karesini PNG olarak kaydeder.
- Sohbette `@isim` veya `:emote` yazın. Ok tuşlarıyla seçin, `Tab` ya da `Enter` ile tamamlayın. `Esc` önerileri kapatır. Liste kapalıyken `Enter` mesajı gönderir.
- Sohbet araçları → **Moderasyon** bölümünde kanala katıldığınızdan beri görülen işlemler listelenir. Susturulduğunuzda kalan süre mesaj kutusunun üstünde görünür. Moderatör adı ve gerekçe Kick paylaşırsa gösterilir.
- Kanal sahibi ve moderatörler kullanıcı kartından susturabilir, yasaklayabilir veya cezayı kaldırabilir; mesajı satırındaki düğmeyle ya da sağ tık menüsünden silebilir; Sohbet araçları → **Moderasyon** bölümünden yavaş, takipçi, abone ve emote modlarını değiştirebilir.
- Moderatörler için her mesajda hızlı düğmeler var: silme, seçtiğiniz en çok üç susturma süresi ve yasaklama. Tek tıkla uygulanır, **Geri al** ile dönülür. Aynı işlemler komutla da yapılır: `/timeout`, `/ban`, `/unban`, `/clear`, `/slow`, `/followonly`, `/subonly`, `/emoteonly`.
- Ayarlar → **Sohbet** → **Rozet çerçeveleri** ile abone, VIP, moderatör ve diğer rozetlerin mesajları ayrı çerçevede gösterilir. Başlangıçta kapalıdır.
- Alınan ödüller (izleyicinin yazdığı metinle), yeni ve hediye abonelikler, KICKs ve baskınlar sohbette görünür.
- Yasaklıysanız, susturulduysanız ya da sohbet modu yüzünden yazamıyorsanız mesaj kutusu bunu kanala girer girmez söyler.
- Dolan ödül sandıkları kendiliğinden açılır. Ödül sağ üstte görünür, sonra emote düğmesine uçar. **Ödüller** sayfasından kapatabilirsiniz.

## Güncellemeler

KickFlex açılışta ve ardından 15 dakikada bir GitHub’da yeni sürüm olup olmadığını kontrol eder. Yeni sürümü arka planda indirir. Güncelleme hazır olduğunda üst çubukta sürüm numarasıyla birlikte **Güncelle** düğmesi görünür.

- **Hemen geçmek için** düğmeye tıklayın. KickFlex güncellenip yeniden başlar. Devam eden kayıt veya indirme varsa önce onu bitirmeniz istenir.
- **İzlemeye devam etmek için** bir şey yapmanız gerekmez. KickFlex’i normal şekilde kapattığınızda güncelleme uygulanır. Bir sonraki açılışta yeni sürüm çalışır.

KickFlex, `update.json` içindeki sürüm ve dosya özetine ait Ed25519 imzasını kontrol eder. Yalnızca daha yeni bir kararlı sürümü ve SHA-256 özeti imzalı bilgiyle eşleşen `RustyKick.exe` dosyasını kabul eder. Bu doğrulama uygulama içi güncellemeler içindir.

## Hesap ve gizlilik

Üst çubuktan **Giriş yap** seçeneğini seçtiğinizde Kick’in giriş sayfası ayrı bir pencerede açılır. KickFlex oturum anahtarını Windows Kimlik Bilgisi Yöneticisi’nde saklar. Hesap menüsünden **Çıkış yap** dediğinizde bu anahtar silinir.

Ayarlar, aramalar, izleme geçmişi ve videolarda kaldığınız yer bu cihazda saklanır. Hesaptan çıkmak bu verileri silmez. İzleme geçmişinizi temizlemek için **Son izlenenler → Geçmişi temizle** seçeneğini kullanın.

KickFlex yayın, sohbet ve hesap işlemleri için Kick’in hizmetlerine bağlanır. Kick’in erişim sınırları veya hizmetteki değişiklikler bazı işlemleri geçici olarak engelleyebilir. Takip işlemi kısıtlanırsa KickFlex, işlemi onaylayabilmeniz için uygulama içinde Kick’in kanal sayfasını açar.

## Geliştirme

[React ve TypeScript arayüzü](src/) WebView2’de çalışır. [Tauri 2 uygulaması](src-tauri/) arayüzü Kick ile iletişimi yöneten [Rust kitaplığına](crates/kick-core/) bağlar. Komutlar ve olaylar [arayüz sözleşmesinde](docs/CONTRACT.md) açıklanır.

Windows x64 üzerinde Node.js 24 LTS ve npm, rustup ile kararlı MSVC araç zinciri, Visual Studio C++ Build Tools ve Windows SDK gerekir. Depo kökünde çalıştırın:

```powershell
npm ci
npm run tauri dev
```

### Test ve derleme

```powershell
node --test "tests/*.test.ts"
cargo test --workspace
npm run tauri build -- --no-bundle
```

Son komut arayüzü ve masaüstü uygulamasını derler. Kurulumsuz çıktı `target/release/rustykick.exe` dosyasıdır.

### Kurulum paketi ve sürüm yayımlama

`npm run setup` Tauri uygulamasını da derler ve `target/publish/RustyKick-Setup.exe` dosyasını oluşturur. Bunun için .NET Framework C# derleyicisi (`csc.exe`) ve NSIS (`makensis.exe`) gerekir. NSIS, `%LOCALAPPDATA%\tauri\NSIS-3.13` klasöründe değilse `MAKENSIS` ortam değişkenine `makensis.exe` dosyasının tam yolunu verin.

`npm run release` doğrudan GitHub’da sürüm yayımlar. Yalnızca yayın yetkisi olan ve GitHub CLI ile oturum açmış kullanıcılar içindir. Windows hesabında [güncelleme açık anahtarıyla](src-tauri/update.pub) eşleşen, DPAPI ile korunan özel imzalama anahtarı bulunmalıdır.

Yayımlamadan önce `package.json`, `package-lock.json` ve `src-tauri/Cargo.toml` sürümlerini birlikte artırın. `npm run setup` ile derleyip güncel `Cargo.lock` dosyasını da kaydedin. Çalışma dizini temiz ve `HEAD`, GitHub’daki `main` dalının son kaydıyla aynı olmalıdır. Betik `vX.Y.Z` etiketiyle kurulum paketini, taşınabilir uygulamayı, eski istemciler için uyumlu kopyayı ve imzalı `update.json` dosyasını birlikte yayımlar.
