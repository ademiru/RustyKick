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

`Ctrl+K` komut çubuğunu açar: takip ettiğiniz canlı kanalları listeler, yazdıkça kanal ve kategori bulur, `sinema`, `kayıt` veya `oled` gibi komutları çalıştırır. `Ctrl+Enter` sonucu yeni sekmede açar. Zil; yayın bildirimlerini, açık sohbetlerde sizden bahsedilen mesajları ve sandık ödüllerini saklar. Seviye düğmesi XP'yi, seriyi ve sandıkları gösterir. Canlı yayınları dile, izleyici sayısına, yayın süresine ve başlıktaki kelimelere göre filtreleyebilirsiniz. Başka bir sayfaya geçtiğinizde yayın mini oynatıcıda devam eder.

- **Ayarlar → Görünüm:** kanaldan ayrılınca yayını durdurmak için mini oynatıcıyı kapatın. Sessiz saatler, uygulama içi canlı bildirimlerini ve bahsetme seslerini susturur. Başlangıç ve bitiş aynıysa tüm gün sessizdir. **Bildirimi dene** her zaman çalışır.
- **Ayarlar → Yayın → Bağlantı:** Kick ve son canlı video sunucusu için sistem DNS’i ile güvenli DNS’i karşılaştırın. Test veya güvenli DNS açıkken sunucu adları önce Cloudflare’a, gerekirse Google’a gönderilir. İkisi de yanıt vermezse normal sorgular sistem DNS’ine döner. Tercih yalnızca KickFlex’in yeni API, sohbet ve canlı yayın bağlantıları içindir. Windows, giriş sayfası ve doğrudan WebView indirmeleri değişmez.
- Yayın bittiğinde Kick aynı yayının kaydını yaklaşık beş dakika içinde erişime açarsa **Kaydı izle** görünür. Kayıt bulunamazsa başka bir yayın açılmaz.
- Geçmiş yayınlarda **Sohbet tekrarı** oynatma ve sarma konumunu izler. Yukarı kaydırıp okuduktan sonra **Videoyla eşitle** ile geri dönün. Bu görünüm salt okunurdur ve Kick’in arşivlediği mesajlarla sınırlıdır.

**İzleme süresi ve ödüller:** Giriş yaptığınızda KickFlex oynatılan her iki dakikada bir izlediğinizi Kick’e bildirir ve ardından [Kick seviye XP’nizi](https://help.kick.com/en/articles/15332522-level-badges) okur. Oynatıcının altında Kick’in eklediği XP’yi, sonraki bildirime kalan süreyi ve sıradaki sandığın ne kadar dolduğunu görürsünüz. Kısa takılmalar, küçültülmüş pencere ve kopan bağlantı sayımı bitirmez; duraklatılan süre bildirilmez. Neyin sayılacağına Kick karar verir. Kanal sayfasında takip tarihinizi, aboneliğinizi ve hediye ettiğiniz abonelikleri de görebilirsiniz. Yayıncının ödülleri için [kanal puanınıza](https://help.kick.com/en/articles/10709188-guide-to-channel-points) tıklayın.

**Ödüller** (yan menüde) Kick seviyeni ve KickFlex'in senin için tuttuğu saatlik XP grafiğini, izleme serini, günlük, haftalık ve etkinlik sandıklarını (uygulamada, Kick'in kendi çarkıyla açılır), drop'ları ilerlemeleri ve alma düğmeleriyle, ve koleksiyonunu tek sayfada toplar. Alınacak bir şey olduğunda yan menüde sayı çıkar.

- Yayın takılıyorsa **Ayarlar → Yayın → Canlı gecikmesi** altında **Dengeli** veya **Kararlı** seçeneğini deneyin.
- Sinema modunda sohbeti videonun yanında ya da üzerinde gösterebilirsiniz. **Ayarlar → Filtreler** bölümünden belirli kelimeleri ve kullanıcıları vurgulayabilir veya gizleyebilirsiniz.
- Kanal açılınca canlı an oynar. **Baştan izle**, yayıncı kayıt tutuyorsa süren yayını en başından açar; **Canlı izle** ile geri dönersiniz.
- **Yayıncı modunun** üstündeki şerit; takip, abonelik, yenileme, hediye abonelik, KICKs ve baskınları olduğu anda ekranda yüzdürür; 10, 20 veya 40 saniye kalırlar. Fareyle üzerine gelince dururlar. Tıklayınca filtreleri, mesajları ve hediye alanları içeren tam liste açılır; isme tıklayınca o izleyicinin kartı gelir. Kick yeni takipçilerin adını yalnızca kanal sahibine ve moderatörlere verir. Kimin takip ettiğini görmek için giriş yapın. Diğer kanallarda şerit, 20 saniyede bir bakarak kaç yeni takipçi geldiğini gösterir. Liste sohbeti açtığınızda başlar ve son 200 olayı tutar.
- **Yayıncı modu** açıkken sohbet başlığından **Kutucuklu mesajlar** seçeneğini açabilirsiniz. A− / A+ ile yazıyı 14–30 px arasında ayarlayın. Normal sohbetin boyutu değişmez. Okumak için sohbeti duraklatıp ardından canlı akışa dönebilirsiniz. Bu sırada bağlantılar ve istekler toplanmaya devam eder.
- **İstek şarkı** gibi bir kanal ödülü kullanan izleyicinin komut yazmasına gerek yok. Ödüle yazdığı şarkı adı veya bağlantı **Şarkı istekleri** bölümüne düşer.
- Kanal sayfasındaki (kendi kanalınız için hesap menüsündeki) **Yayıncı modu** pencereyi sohbete ve panellerinize ayırır: şarkı istekleri, bağlantılar, kanal etkinlikleri, yayın görüntüsü, moderasyon, mesaj arama, topluluk ve sohbet istatistikleri. **Paneller** düğmesinde dört hazır düzen var. Paneli başlığından sürükleyerek taşıyın, aradaki çizgilerden boyutlandırın; düzen hatırlanır. Üstteki çubuk yayın süresini, izleyiciyi ve bu oturumda gelenleri gösterir; tıklayınca tüm sayılar açılır ve yeni oturum başlatılabilir. Geri dönmek için mesaj kutusunun dışındayken `Esc` tuşuna basın.
- **Şarkı istekleri** müzik ve video bağlantılarını, `!istek sanatçı – şarkı`, `!sr sanatçı – şarkı` yazılarını ve şarkı ödüllerini toplar. **Sıradakini aç** ilk şarkıyı tarayıcıda açar ve **Açılanlar** bölümüne taşır; bu, şarkının çaldığını değil açıldığını gösterir. Aynı şarkı iki kez istenirse tek satırda birleşir. **Sıradaki yap** ile öne alın, bir izleyicinin kaç şarkı bekletebileceğini sınırlayın ya da **İstekler** düğmesini kapatın; kanal puanıyla istenen şarkılar yine sıraya girer. Bağlantılar kendiliğinden açılmaz. Bir müzik bağlantısını kaldırmak onu iki listeden de siler.
- Yayıncı modunda açtığınız kanalın sırası, bağlantıları, etkinlikleri ve sayıları bu cihazda 10 saat saklanır; uygulama kapansa veya güncellense de kaybolmaz. Sohbet koptuğunda kaçan mesajlar Kick'in son mesajlarından tamamlanır. Moderatör sohbeti temizlerse bağlantılar silinir, şarkılar kalır.
- **Son izlenenler** bölümünden geçmiş yayınlara kaldığınız yerden devam edebilirsiniz.
- Canlı yayın kayıtları, indirilen geçmiş yayınlar ve klipler `Videolar\KickFlex` klasörüne, ekran görüntüleri ise `Resimler\KickFlex` klasörüne kaydedilir.

Ana sayfada filtrelerinize uyan, en fazla 100 izleyicili küçük kanallar ayrı gösterilir. Ücretsiz takip, ücretli abonelik ve hediye abonelik farklıdır. **Abonelikleri yönet** ücretli abonelikler için Kick'i açar. Takipten çıkmak ödemeyi iptal etmez.

**Düzen ve önizleme:** Ana sayfadaki sıralama düğmesiyle bölümleri, sol menüdeki tutamaçlarla sabitlenen kanalları taşıyın. Tutamaçlarda ↑ ve ↓ tuşları da çalışır. Sohbetin veya kenar çubuğunun kenarını sürükleyin; çift tıklayarak genişliği sıfırlayın. **Görünüm** bölümünden dar menüyü seçebilir ve sessiz yayın önizlemelerini kapatabilirsiniz.

Zaman çubuğunun üzerine gelince kayıtlarda ve kliplerde ilgili kare, canlı yayında ise yakın zamanda izlediğiniz kısımlardan örnekler görünür. **Yayın → Ortam aydınlatması** videodan renk alır ve varsayılan olarak kapalıdır.

### Klavye kısayolları

- `Ctrl+K` veya `/` komut çubuğunu açar. `Alt+←` ve `Alt+→` sayfalar arasında gezinir; oklara sağ tıklayınca sayfa listesi açılır. `F5` sayfayı yeniler.
- `Ctrl+,` ayarları açar. Sohbet kutusunda `Ctrl+E` favori emote’ları açar. Emote düğmesine sağ tıklamak da aynı işi yapar.
- Bir kanala orta tıklayın ya da `Ctrl` ile tıklayın; arka planda yeni sekmede açılır. `Ctrl+T` sekme açar, `Ctrl+W` kapatır, `Ctrl+Tab` sonrakine geçer, `Ctrl+1`–`9` seçer. Yalnızca bulunduğunuz sekme oynar.
- **Çoklu izleme** altı yayına kadar aynı anda oynatır. Görüntüye tıklayınca (ya da `1`–`6`) ses ve sohbet ona geçer; diğerlerinin sesini kendi çubuğundan açabilirsiniz. `F` tam ekran yapar. Sohbet başlığındaki bölme düğmesi ilkinin altında ikinci bir sohbet açar.
- Çoklu izlemede **XP** düğmesi, sesten bağımsız olarak Kick’e bildirilecek tek yayını seçer. Seçilen yayın kapanırsa geri dönene kadar oynayan başka bir yayın bildirilir.
- `Boşluk` veya `K` oynatır ya da duraklatır. `M` sesi kapatır veya açar.
- `←` ve `→` 10 saniye, `Shift` ile 1 saniye geri veya ileri sarar. Videonun ilerleme çubuğu üzerinde tekerlek 5 saniye (`Shift` ile 1 saniye) sarar. Canlı yayında yalnızca oynatıcıda hâlâ erişilebilen bölüme dönebilirsiniz.
- `T` sinema modunu, `F` tam ekranı, `P` ise diğer programların üstünde duran yüzen pencereyi açıp kapatır. Bu modlarda `↑` ve `↓` sesi ayarlar. `Esc` geçerli moddan çıkar.
- `C` sohbeti açıp kapatır. `S` videonun o anki karesini PNG olarak kaydeder.
- Mesaj kutusunun solundaki rozet düğmesi o kanalın sohbetindeki **isim renginizi** ve **rozetlerinizi** belirler: en fazla dört kanal rozeti ve dört Kick rozeti. Değişiklikler hemen Kick hesabınıza kaydedilir.
- Sohbette `@isim` veya `:emote` yazın. Ok tuşlarıyla seçin, `Tab` ya da `Enter` ile tamamlayın. `Esc` önerileri kapatır. Liste kapalıyken `Enter` mesajı gönderir.
- Sohbet araçları → **Moderasyon** bölümünde kanala katıldığınızdan beri görülen işlemler listelenir. Susturulduğunuzda kalan süre mesaj kutusunun üstünde görünür. Moderatör adı ve gerekçe Kick paylaşırsa gösterilir.
- Kanal sahibi ve moderatörler kullanıcı kartından susturabilir, yasaklayabilir veya cezayı kaldırabilir; mesajı satırındaki düğmeyle ya da sağ tık menüsünden silebilir; Sohbet araçları → **Moderasyon** bölümünden yavaş, takipçi, abone ve emote modlarını değiştirebilir.
- Moderatörler için her mesajda hızlı düğmeler var: silme, seçtiğiniz en çok üç susturma süresi ve yasaklama. Tek tıkla uygulanır, **Geri al** ile dönülür. Aynı işlemler komutla da yapılır: `/timeout`, `/ban`, `/unban`, `/clear`, `/slow`, `/followonly`, `/subonly`, `/emoteonly`.
- Ayarlar → **Sohbet** → **Rozet çerçeveleri** ile abone, VIP, moderatör ve diğer rozetlerin mesajları ayrı çerçevede gösterilir. Başlangıçta kapalıdır.
- Alınan ödüller (izleyicinin yazdığı metinle), yeni ve hediye abonelikler, KICKs ve baskınlar sohbette görünür.
- Yasaklıysanız, susturulduysanız ya da sohbet modu yüzünden yazamıyorsanız mesaj kutusu bunu kanala girer girmez söyler.
- Dolan sandıklar otomatik açılır. Bu özelliği **Ödüller** sayfasından kapatabilirsiniz. Sonuca tıklayarak **Sandık geçmişi** bölümüne gidin. KickFlex her hesap için son 60 sonucu bu cihazda saklar. Kick ödülü henüz bildirmediyse **Sonuçları kontrol et** düğmesini kullanın.

## Güncellemeler

KickFlex açılışta ve ardından 15 dakikada bir GitHub’da yeni sürüm olup olmadığını kontrol eder. Yeni sürümü arka planda indirir. Güncelleme hazır olduğunda üst çubukta sürüm numarasıyla birlikte **Güncelle** düğmesi görünür.

- **Hemen geçmek için** düğmeye tıklayın. KickFlex güncellenip yeniden başlar. Devam eden kayıt veya indirme varsa önce onu bitirmeniz istenir.
- **İzlemeye devam etmek için** bir şey yapmanız gerekmez. KickFlex’i normal şekilde kapattığınızda güncelleme uygulanır. Bir sonraki açılışta yeni sürüm çalışır.

KickFlex, `update.json` içindeki sürüm ve dosya özetine ait Ed25519 imzasını kontrol eder. Yalnızca daha yeni bir kararlı sürümü ve SHA-256 özeti imzalı bilgiyle eşleşen `RustyKick.exe` dosyasını kabul eder. Bu doğrulama uygulama içi güncellemeler içindir.

## Hesap ve gizlilik

Üst çubuktan **Giriş yap → Google ile devam et** veya **Kick ile giriş yap** seçeneğini kullanın. KickFlex giriş çerezlerini bu cihazda, tarayıcınızdan ayrı bir WebView2 profilinde tutar. Bu profil Google girişinizi de hatırlayabilir. Kick oturum anahtarı güncellemeler arasında Windows Kimlik Bilgisi Yöneticisi’nde saklanır. **Çıkış yap** hem anahtarı hem giriş profilini temizler. Kick oturumun süresini sonlandırırsa yeniden giriş gerekir.

Ayarlar, aramalar, izleme geçmişi ve videolarda kaldığınız yer bu cihazda saklanır. Hesaptan çıkmak bu verileri silmez. İzleme geçmişinizi temizlemek için **Son izlenenler → Geçmişi temizle** seçeneğini kullanın.

Yayıncı modunda istenen şarkıların adını göstermek için KickFlex, sıradaki bağlantıları YouTube, Spotify veya SoundCloud'a sorar.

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
