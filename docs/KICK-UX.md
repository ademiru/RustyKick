# Kick arayüzü: şikâyetler ve RustyKick'in cevabı

Kullanıcıların Kick'in web arayüzüyle ilgili açıkça yazdığı sorunlar ve RustyKick'te karşılıkları. Her madde bir kaynağa dayanır; "uygulandı" yazanlar uygulamada denendi.

## Sohbet

| Şikâyet | Kaynak | RustyKick |
|---|---|---|
| Yukarı kaydırınca sohbet durmuyor, okunan satır kayıyor (Windows 11) | [r/KickStreaming, Mart 2026](https://www.reddit.com/r/KickStreaming/comments/1ruf5xv/kick_chat_wont_pause_when_scrolling_up_windows_11/) | Uygulandı: yukarıdayken gelen mesajlar bekletilir, altta "Yeni mesajlar · N" düğmesiyle en alta dönülür. |
| Spam, aynı mesajın tekrarı, emote duvarları | [KickSanitizer](https://raw.githubusercontent.com/thened/KickSanitizer/main/README.md), [BetterChat](https://github.com/AnisAbdellatif/BetterChat) | Uygulandı: **Sade sohbet** aynı kişinin 15 sn içindeki tekrarlarını ve 5+ emoteli mesajları gizler; bahsetmeler, yanıtlar, arkadaşlar ve moderatörler her zaman görünür. Gizlenen sayısı ve "Hepsini göster" listede durur. |
| Sabit mesaj sohbeti kaplıyor | [KickSanitizer](https://raw.githubusercontent.com/thened/KickSanitizer/main/README.md) | Uygulandı: sabit mesaj katlanır ve bu tercih hatırlanır. |
| Rozetler (seviye, abone) görünmüyor ya da anlaşılmıyor | [Kick: seviye rozetleri](https://help.kick.com/en/articles/15332522-level-badges), [Combined Chat](https://combinedchat.com/kick-badges) | Uygulandı: kanala özel abone rozetleri ve Kick'in kendi rozet görselleri; "Hakkında" bölümünde kanalın abone rozet basamakları. |

## Keşif

| Şikâyet | Kaynak | RustyKick |
|---|---|---|
| Dil filtresi çalışmıyor, seçili dili sıfırlamak zor | [r/KickStreaming, Haziran 2024](https://www.reddit.com/r/KickStreaming/comments/1ddh57h/problem_with_filter_by_language/) | Uygulandı: ana sayfada kalıcı dil seçimi (Tümü / English / Türkçe / diğerleri); aynı seçim yan menüdeki önerilere de uygulanır. |
| İstenmeyen yayıncıyı engelleme yok | [r/Kick](https://www.reddit.com/r/Kick/comments/15pciob) | Uygulandı: kanal ve kategori gizleme her listede geçerli. |
| Kategori filtresi isteniyor | [r/LivestreamFail](https://www.reddit.com/r/LivestreamFail/comments/14pa9xm) | Uygulandı: kategori gizleme ve kategori içi filtreler (izleyici, süre, dil, kelime). |
| Öneriler kapatılamıyor; Kick'in "önerme" seçeneği öne çıkanları ve Gözat'ı kapsamıyor | [Kick yardım](https://help.kick.com/en/articles/18929964-how-to-stop-a-channel-from-being-recommended-to-you-on-kick) | Uygulandı: "Önerilen kanallar" yan menüde katlanır, kapalıyken hiç istek atılmaz. |

## Oynatıcı ve VOD

| Şikâyet | Kaynak | RustyKick |
|---|---|---|
| Kalite seçimi her yayında Auto'ya dönüyor | [r/KickStreaming](https://www.reddit.com/r/KickStreaming/comments/1p0eauv/theres_so_many_websitefunctionalityuseability/) | Uygulandı: seçilen kalite ve ölçülen bağlantı hızı hatırlanır. |
| VOD konumu hatırlanmıyor | aynı kaynak | Uygulandı: kaldığın yer kaydedilir, "Son izlenenler"de devam edilir. |
| VOD zaman çubuğunda ince ayar yok | aynı kaynak | Uygulandı: `Shift+←/→` 1 sn; çubuk üzerinde tekerlek 5 sn, `Shift` ile 1 sn; çubuğun üstünde zaman balonu. |
| Canlı yayın zamanla geride kalıyor | aynı kaynak | Uygulandı: canlı gecikme modu (Düşük / Dengeli / Kararlı) ve "Canlıya dön". |
| Videoya tıklayınca durmuyor | aynı kaynak | Uygulandı: tek tık oynat/duraklat, çift tık tam ekran. |
| Mini oynatıcı kapatılamıyor | aynı kaynak | Uygulandı: mini oynatıcı sürüklenir, boyutlanır, kapatılır. |

## Hesap

| Konu | Kaynak | RustyKick |
|---|---|---|
| İzleme süresi (seviye XP'si) | [Kick: seviye rozetleri](https://help.kick.com/en/articles/15332522-level-badges) | Uygulandı: RustyKick oynatıcısı canlı yayın oynarken Kick'e izlendiğini bildirir; ölçümde 2 dakikada +4 XP. |
| Kanal puanı | [Kick: kanal puanları](https://help.kick.com/en/articles/10709188-guide-to-channel-points) | Uygulandı: aynı bildirimle birikir; Kick penceresi kapalıyken 15 dakikada 9.570 → 9.630 (5 dakikada +20) ölçüldü. |
| Kanaldaki geçmişin | Kick kanal sayfası (`/channels/{id}/me`) | Uygulandı: kanal sayfasında takip süresi, abonelik (ücretli/hediye, toplam ay, bitiş tarihi) ve hediye ettiğin abonelikler. |
| Yayıncının abone sayısı | [Kick Dev changelog](https://docs.kick.com/llms-full.txt) | Yapılamadı: `active_subscribers_count` yalnızca Kick geliştirici uygulaması (OAuth istemci kimliği ve sırrı) ile okunur; oturum token'ı kabul edilmiyor. En yüksek abone sayısı hiçbir Kick kaynağında yok. |
