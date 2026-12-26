# MARATONE

[简体中文](README.md) · **English** · [繁體中文](docs/README.zh-TW.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md)

**Switch stations. Keep listening.**

MARATONE is an independent music player. Windows x64 supports NetEase Cloud Music, QQ Music, KuGou Music, Spotify and Apple Music. The macOS, Linux and Android test builds support NetEase, QQ Music and KuGou. Each service keeps its own recommendations, history and playback position.

[Download the portable Windows app](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) · [Release notes and checksums](https://github.com/yasneg616/maratone/releases/latest) · [Install on other systems](#platforms)

## MARATONE — STAY · Many Platforms, One Deck

[![MARATONE — STAY · Download the trailer](design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

[↓ Download the trailer](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4) · 00:52 · 1080p · MP4 · 59.7 MiB

![The MARATONE deck playing the built-in track Drift](design/deck.jpg)

| Orbit view · `O` | Immersive mode · `F` |
| --- | --- |
| ![Album art surrounded by the orbit visualizer](design/ring.jpg) | ![Curved screen in immersive mode](design/immersive.jpg) |

## Play your first track

Use the double arrows at the right end of the bottom bar to select NetEase, QQ Music or KuGou. Open **Library → Browse top tracks** and pick a playable song. The rest of the list follows in the queue. For your own playlists, sign in through the service’s official login in Library, then sync your playlists.

If a song does not come in the quality you chose, the best one that can be played is used, and the quality you hear is shown beside the title. If a song is reported as unavailable, check your sign-in and membership.

| macOS · Settings → Sound → Equalizer | Linux · Queue (sample tracks) |
| --- | --- |
| ![macOS · Settings → Sound → Equalizer](design/macos-eq.png) | ![Linux · Queue (sample tracks)](design/linux-queue.png) |

### Android

| QQ Music · Top tracks | NetEase · Artist | Orbit view | Immersive mode |
| --- | --- | --- | --- |
| ![QQ Music · Top tracks](design/android-qq.png) | ![NetEase · Artist](design/android-cloud-artist.png) | ![Orbit view](design/android-ring.png) | ![Immersive mode](design/android-immersive.png) |

On Android, tap the square at the bottom of the artwork to open Orbit view. Tap the center to play or pause, swipe the cover to change tracks and turn the ring to seek. Use Back to return to the deck, then tap the bottom-right immersive control for full screen.

Screenshots from the v0.4.0 [test run](https://github.com/yasneg616/maratone/actions/runs/50802202663). Android ran on an emulator.

## Getting started

Double-click `MARATONE.exe`. The portable app is unsigned. Each version unpacks once, the first time you start it (about 370 MB, in `%LOCALAPPDATA%\MARATONE`), and starts straight from there afterwards. A new version clears the old one away. To remove the player, delete that folder along with `MARATONE.exe`. It stores sign-in sessions and local playlists in your Windows user profile’s application data folder. Spotify and Apple Music require WebView2 Runtime and .NET Framework 4.8.

In version **v0.8.11** the ring in Orbit view glitches for a moment on heavy drum hits: blocks swap colour, strips tear, or a slab loses its signal. Since v0.8.10 the player no longer stutters when a playlist of thousands of songs is opened in the library or returned to. The graphics card has much less to do while a song plays, music videos run more evenly, and on phones the titles of your own files no longer overlap with the artist. Since v0.8.9 the player can align desktop lyrics to the right and put them at any of nine places on the screen with one click. When your system has animations off and the player stands still for that reason, it now says so and can move all the same. Since v0.8.8 the player loads the next song ahead, so there is hardly any silence between two songs. On Windows it starts much faster from the second time on. The cover gathers into the ring and bursts out of it again, and the ring is built piece by piece on the bass drum. v0.8.7 brought desktop lyrics to Android, where they float over other apps. The notification there has a progress bar and a heart, and can show the line being sung. It also fixed search results that sometimes stopped loading at “…”. Since v0.8.6 the player asks new listeners how they want to start, lists the albums of an artist and lets you collect them, keeps the library where you left it, turns the volume by the wheel and ↑ ↓, and lets you choose the size and alignment of desktop translations. Since v0.8.5 you can drag songs to another place in the queue or take them out, a search also looks through your own music folders, and the media controls of the system show title and cover. Since v0.8.4 the Android app can keep music folders in the library, and the title can go back on the ring. Since v0.8.3 a song goes on by itself when a lost connection comes back. Since v0.8.2 you can pull the queue out at the right of Orbit view, Settings and the other menus slide out from the right, you can [move the cache](#settings) to another folder, and the whole queue is kept when you reopen the app. You can [open playlists by their links](#getting-started). Likes and playlist changes can be undone. The player shows an error code when something goes wrong, lets you [report a problem](#settings) from Settings, and no longer puts lyrics over the buttons in immersive mode on phones. You can [choose your own colours](#settings). It plays NetEase Cloud Music, QQ Music, [KuGou Music](#kugou-music), Spotify and Apple Music. The player switches to a quality that plays when a song does not have the one you chose. It keeps your own music folders in the library, lets you [resize every part](#settings) of the interface, adds shuffle and Pulse mode, which keeps queueing similar songs, and builds the ring piece by piece on the beat. The interface follows your system language. Since v0.4.0 the player can [update itself](#updating). In ring view, turn the ring like a record to seek, and click the artist to open their page. Playing a song from a list now queues the whole list. For videos and beat effects on Spotify and Apple Music, see [how these features work and their limits](#how-spotify-and-apple-music-integration-works).

The interface starts in Simplified Chinese and can be switched to English under [Settings](#settings). This guide gives the Chinese labels of key controls. MARATONE is independent of all five services. Account permissions, region and website changes can affect playback and sync. The heart and playlist controls can modify your signed-in account. Check the service and look for the local label (本机) before confirming.

To run from source, install Node.js and npm. We tested with Node 24. Double-click `MARATONE.cmd` to open the last frontend build. After editing the source, run `npm start` to rebuild and launch. Close the unpacked player before running `npm run dist`. It produces a portable `release\MARATONE.exe` and an unpacked `release\win-unpacked\MARATONE.exe` that needs the rest of its folder.

- The first time it opens there are three ways to begin: play the NetEase chart (no account), sign in to your service, or choose a music folder. `Esc` skips them. They do not come back after that.
- Try three built-in synth tracks without signing in. Use Add audio (添加音频) to select multiple local files or enter a direct HTTPS audio URL. The first new track starts playing.
- **Open a playlist by its link**: paste a playlist link from NetEase, QQ Music or KuGou into the search box or Add audio. Web addresses, short links from the phone apps and the whole shared text all work. For a link from another service, press **Switch and open**. Private playlists cannot be opened.
- Local files and manually added URLs last for the session. Volume and repeat are remembered, unless you turn that off in Settings. External sources use default artwork. Seeking is unavailable for streams without a known duration, including live broadcasts.
- To keep your own music in the library, click Add audio (添加音频) → Add a music folder, or choose folders in Settings › Music on this device. You can add several, and folders inside them are read too. MP3, FLAC, WAV, OGG, OPUS and M4A work, with title, artist, album, cover and lyrics from an `.lrc` file of the same name. Files are only read, never changed, and removing a folder does not delete any music. New and deleted files are picked up when you open the folder again or click Scan again. The Android app takes folders too; the system does not allow the whole Download folder, but a folder inside it is fine. A search in NetEase, QQ Music or KuGou also looks through these folders and shows what it finds above the platform’s results, with or without a network.
- Audio source (音源通道) reads the current Windows media session through PowerShell and GSMTC. You can request a track change, play or pause if the target app supports it. Refresh first to check which app is active. It could be your browser or MARATONE itself.
- Drag the square on the divider left or press `O` for **Orbit view**. Click the cover to play or pause. Swipe it sideways or press ← or → to change tracks. Grab the ring anywhere outside the cover and turn it to seek: once round is the whole song, and the music stops under your hand and scratches like a record (Spotify and Apple Music only seek, without the sound). Click the green line to jump there, or the artist to open their page. Repeat and volume are at the top. Pull the green bar at the right edge further left, or press `Q`: a green strip that says MARATONE comes out and turns into the queue, where you can pick a song and choose repeat, repeat one, shuffle or Pulse mode. Push it back to the right or press `Q` again to close it. Each lyric line appears at a new point on the ring, with a glitch effect clearing the previous line. Spotify and Apple Music automatically open their lyrics pages for this.
- When Orbit view opens, the cover gathers into the disc in the middle and the ring lights up behind it. When it closes, the disc bursts back into the cover. The ring starts from a few lone slabs: each bass drum puts in the next one, the snare chips off splinters, and a full ring flashes once and starts over with a new layout. About every two seconds a heavy hit makes the ring glitch for 0.2 seconds, but never under the lyrics. Turn off Interface effects to have no glitches. Choose small, standard or large under Settings › Look › Ring movement; small has no flash and no glitches. The title hangs in the top left corner, or lies along the ring like a tonearm if you choose that under Settings › Look › Title in Orbit view. MARATONE analyzes audio in memory on your device without changing playback or saving audio.
- Press `F` for **immersive mode**. When a music video is available, the curved wall shows it in purple at its original resolution. The video is muted so you hear the track. MARATONE skips the intro to align the video. Otherwise the usual visuals continue. Look for `MV` in lists or click the badge in the top bar to watch. Press `V` to toggle videos. Drag along the line between the headphones and the tower to seek.
- A 1080p video typically uses 80–330 MB per song. If only 720p is available, expect 15–60 MB. The first sync reads another 10–25 MB. Press `V` to turn videos off and save data. The player remembers your choice.
- Volume: a long slider comes out when the pointer is on the volume. The wheel and ↑ ↓ change it too, also in immersive mode.
- The library stays where you left it, and the row of the song that is playing is inverted. Press **Library** again for all playlists. Search results load more as you scroll. Press the album under the title to open it. Artist pages list their albums, and albums can be collected on this device. After signing in to NetEase, the albums collected in your account are listed as well.
- The window opens in the size and place where you left it.
- The double arrow at the far right of the bottom bar switches services. Only one is active at a time. Switching stops playback, cancels pending requests and closes the previous background player. You stay signed in. Changes already sent to a server may still go through.

## History and resume

- Open Recently played (最近播放) next to Recommendations (推荐) to pick up where you left off. Each service keeps its last 50 tracks locally. Switching accounts on the same service leaves that history visible. 清空此平台记录 clears only the current service’s history and resume data.
- When you reopen the app or return to a service, it restores the track and position. Press Play or Space to start listening. NetEase, QQ Music and KuGou request a fresh stream and keep the whole queue (above 3,000 tracks, the 3,000 around the current one). Built-in tracks also support resume.
- If the connection drops in the middle of a song, it stops there and goes on by itself when the connection is back (for up to 15 minutes; after that, press play). Pause while it waits and it stays paused. Started offline, MARATONE loads its home page once there is a connection.
- Near the end of a NetEase, QQ Music or KuGou track, the next one is loaded ahead, so there is hardly any silence in between. Reorder the queue or remove that track at this point and the new order counts.
- Spotify and Apple Music find the track again in the official web player. Choose a result if several versions match. Sign-in status, preview limits and available controls determine whether you can play and seek.
- Tracks start at full volume. Turn on Fade in and out in Settings for a three-second fade at each end. For tracks shorter than six seconds, each fade takes half the duration. On the web players, fades affect only controllable local audio. Other devices keep their volume.

## Likes, playlists and the queue

- Click the heart beside the artist to like or unlike a song on the current account when available. NetEase and QQ Music recheck the account list. Spotify and Apple Music read the official player controls. KuGou hearts are saved locally. A heart marked 本机 saves locally. If a change is unconfirmed, check your account on the service. You can separately choose 收藏到本机 to save a local favorite.
- Click **＋** to see editable account playlists first, choose a local playlist or create one in the last row (新建歌单). Once the service confirms, a notice shows how many songs the playlist holds now, and Undo (撤销) reverts the change. Spotify and Apple Music use their website menus for confirmation. If unavailable, you can save locally. Local playlists stay in the library by service after sign-out. For web players they store only title and artist. Click an entry to search and choose a version.
- NetEase, QQ Music and KuGou offer Play next (下一首播放) and Add to end (加入队尾) in library and search rows. Play next turns off single-track repeat. Shuffle queue (打乱队列) keeps the current track and position, shuffles the rest and leaves the original playlist intact.
- You can tidy the queue yourself: drag a song up or down to move it, or point at it and click × to remove it. On a phone, hold a song to drag it and swipe left to remove it. You have a few seconds to undo. On the keyboard, `Delete` removes and `Alt+↑` `Alt+↓` moves. The song that is playing cannot be removed. Playlists are not changed.
- The repeat button cycles through repeat all, repeat one and **play at random**. Random play goes through the whole queue once before it starts over, Previous returns to the track you really heard before, and the order of the queue does not change.
- Pulse (心动), next to the track number, starts **Pulse mode**: it keeps adding songs like the one that is playing until you click it again. When you are signed in it uses the Heartbeat mode of your NetEase account or the personal radio of your QQ Music account. On KuGou it picks songs that share public playlists with the artist. Without a sign-in, or if the account returns nothing, it uses public similar-song suggestions. Spotify and Apple Music do not have this button.
- The clock in the bottom bar pauses playback after 15, 30, 45, 60 or 90 minutes. Switching services or quitting cancels it. The web player must have a working pause control.
- Clicking a song in a playlist, album or artist page queues the whole list and plays on from there. A song picked from search results goes in after the current one and plays at once, and the rest of your queue stays. When moving on by itself, the player skips songs without a source, up to 12 in a row. A song you click yourself tells you why it cannot play.

## Settings

Click the slider icon in the top bar or press `,`. Settings and the other menus slide out from the right. Press `Esc`, click beside them, or push their green edge to the right to close them.

- **Play**: quality for NetEase and QQ Music (KuGou has standard only), fade in and out (off by default), resume at start, remember volume and repeat.
- **Music on this computer**: the folders shown in the library.
- **Sound**: output device, and a ten-band equaliser with seven presets. These apply to NetEase, QQ Music, KuGou and audio you add yourself. Spotify and Apple Music play through their own players.
- **Lyrics**: translations, size, and timing in steps of 0.1 second. For desktop lyrics: size, size of the translation, alignment (left, centred, right), lock, open at start, and nine places on the screen: click one to put them there, and lines keep to that side.
- **Look**: five languages (简体中文, 繁體中文, English, 日本語, 한국어; playback continues while you switch; until you choose one, MARATONE follows the system language, or uses English if it is none of these), overall size, the size of each part, whether the ring follows the beat and how far it moves, cover motion, interface effects, and the opening animation (full, 11 seconds; short, 3 seconds; or never). A click or any key skips it.
- **Colours**: eight ready sets, or a colour of your own for each part.
- **Immersive mode**: whether to play music videos, the highest quality, and whether to look up videos for Spotify and Apple Music.
- **System**: close to tray, start with the computer (Windows portable build only), always on top, and global shortcuts (`Ctrl + Alt + P / ← / →`). All off by default.
- **Privacy and storage**: play history, temporary files, and resetting the settings. Clearing and resetting keep your sign-ins and playlists. Covers and sound are cached on the system drive by default, and on Windows and Linux you can choose another folder: the player makes a `MARATONE Cache` folder in it, uses it from the next start, and deletes the old cache. Sign-ins and playlists stay where they are.
- **About and updates**: for updates, see below. **Report a problem** fills in a GitHub form with what you wrote, the version and the last errors. Nothing is public until you confirm it in the browser, and you need a GitHub account; without one you can copy the text. The code on the screen (such as `TEMPO-403`) and the file and line beside it are explained in [Error codes](docs/ERRORS.md) (in Chinese). Please keep them in your screenshots.

**Colours**: Settings › Colours has Acid (the original), Signal orange, Hot pink, Ultramarine, Cold cyan, Bone and Charcoal, and One per page, where the main page, library, queue and lyrics each have a colour. You can also pick any colour for each part, including the accent beside the cover and in dialogs, both colours of the ring, and the desktop lyrics. Text always turns dark or light so that it can be read. An open ring and the desktop lyrics change at once. Covers keep their own colours, and dialog titles keep the colour of the platform.

**Sizes**: Look › Open panel has a slider for the title, artist, lyrics, queue, navigation, progress line, play buttons, volume, cover, logo block, the ring and the text on it, and one for everything at once. While the panel is open, each part of the page has a frame. Drag its lower right corner or scroll over it to resize, and double-click to reset.

The window can be as narrow as 420 pixels. On upright monitors and in narrow windows the cover sits above the controls. The curved screen in immersive mode follows the width, with the whole video in the middle.

### Updating

From v0.4.0 on, the Windows portable build updates itself under **Settings › About and updates**. **Update** downloads the new `MARATONE.exe`, checks it against the SHA-256 sum on the release page, and restarts into it. If you would rather not restart yet, it is put in place when you quit. An interrupted download can be resumed. The folder that holds the program must be writable.

By default the player asks GitHub once a day whether there is a new version, and marks the settings icon if there is. It never downloads by itself. The request carries no account or listening data, and you can turn it off. The Linux and macOS builds only tell you about a new version; get those packages as described below. On Android, Download fetches the package in your browser. Open it to update. When you open Spotify or Apple Music, it also reads [`places.json`](native/places.json) from this project on GitHub, at most once a day. When either website changes, that file tells the player where the playlists, lyrics and buttons have moved, without a new version. It holds places only, never code, and the request carries no account or listening data. If it cannot be read, the built-in copy is used. Turning off automatic update checks turns this off too.

<a id="platforms"></a>

## Linux, macOS and Android (in testing, not stable)

**The versions for these three platforms are still being tested and are not stable.** They may fail to start, crash or lack features. Use the Windows version for everyday listening.

| System | v0.8.11 | Installation |
| --- | --- | --- |
| macOS · Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/download/v0.8.11/MARATONE-macos-arm64.dmg) | Open the `.dmg`, drag MARATONE to Applications and launch it. |
| macOS · Intel | [DMG](https://github.com/yasneg616/maratone/releases/download/v0.8.11/MARATONE-macos-x64.dmg) | Open the `.dmg`, drag MARATONE to Applications and launch it. |
| Linux · x64 | [AppImage](https://github.com/yasneg616/maratone/releases/download/v0.8.11/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/download/v0.8.11/MARATONE-linux-x64.tar.gz) | In the download folder, run `chmod +x MARATONE-x86_64.AppImage`, then double-click the AppImage. |
| Android 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/download/v0.8.11/MARATONE-android.apk) | Open the `.apk` on your phone and follow the prompts. v0.8.4 and older have to be uninstalled once, which clears local app data. Later versions install over each other. |

- NetEase Cloud Music, QQ Music and KuGou only. Spotify and Apple Music need WebView2, and Audio source needs the Windows media session.
- The macOS app has no developer signature. Allow it under System Settings › Privacy & Security the first time you open it.
- Ubuntu 24.04 and later restrict the Chromium sandbox by default, so the AppImage may not start as it is.
- The Android app (8.0 or later) shows the same interface in the system WebView. While it plays in the background, you can change tracks, seek and like a song from the notification and the lock screen. Turn on desktop lyrics at the foot of the deck; the first time, Android asks you to let MARATONE display over other apps. They appear once you leave the player, and you can drag, resize and lock them. The notification unlocks them again. It can also show the line being sung: see Settings › Lyrics. There is no tray. On mobile data, immersive mode asks before it plays a video. Turning the ring during NetEase, QQ Music or KuGou playback produces a synthesized scratch sound. Every package after v0.8.4 carries the same signature, so a new version installs over the old one and keeps your data. Coming from v0.8.4 or older, uninstall one last time. From v0.8.5 on, the system WebView has to be version 88 or later; if it is older, the app says how to update it.

Build with `npm run dist:linux` or `npm run dist:mac` on the system in question. For Android, run `npm run build:android`, then `gradle -p android :app:assembleDebug` with JDK 17 and the Android SDK.

## Recommendations

Click 推荐 beside the track number to open or close recommendations for the current service. Browsing never starts playback. Use the double arrow at the bottom right to switch services.

- NetEase shows daily picks. QQ Music and KuGou show recommended playlists with up to 100 tracks each. QQ Music prioritizes 每日30首 when available. Switch lists at the top. Click 刷新 to refresh. Choosing a track queues the list and starts at your selection.
- Spotify and Apple Music return to the official home page in the background and show the songs, albums and playlists it has loaded. Apple Music guests see the New page. The service decides what can open or play.
- Guests can browse public content. Signed-in requests use the current account session and may still return public picks. Recommendations stay separate and are never saved permanently on this device.

## Spotify and Apple Music

Selecting either service opens the MARATONE deck. Click the top-right search icon or press `/` and select a song or album below the title. Library (音乐库) scrolls through accessible playlists and loads tracks when you open one. Choose 登录 to sign in on the official site, then 返回播放台 if needed. No developer credentials are required.

- The official web player runs in the background. MARATONE uses visible track details, search and playback controls. The bottom bar controls only the active service. Site layout, account permissions, region and loading state affect availability. The service controls playback and quality.
- Repeat and shuffle in the bottom bar and at the top of Orbit view press the website’s own buttons. They disappear when the site has no such control.
- Playlist and track sync can exceed 90 items. Regular search and recommendations still show up to 90. Counts reflect what actually loaded and may omit collapsed or hidden items. Playlists load on demand and the app drops its copy when you switch. Picking a track stops scrolling. Click 重新同步 to restart.
- Once signed in, use 新建歌单, 管理歌单 or **•••** beside a track where the site offers them. After editing a name, click 填入名称 and choose the site’s save action. Verify the destination, confirm, then sync to check the result. The app skips unavailable or unrecognized options.
- Click 歌词 during playback, then 切换译文 if available. The site provides highlighting, line seeking and translation languages. MARATONE uses no external lyrics service or machine translation.
- Sign-in sessions live separately under `embedded/spotify` and `embedded/apple` in the app data folder. Old Edge sessions do not migrate automatically. Switching stops playback and preserves sign-in.
- Windows x64, WebView2 Runtime and .NET Framework 4.8 are required. The first build uses PowerShell to download and verify Microsoft’s WebView2 SDK and compile the embedded component.
- `npm run test:players` uses an isolated profile without signing in. It checks both live sites, search, Apple Music previews, switching, mute, single-service playback, request cancellation and exit. Local test pages cover long lists, duplicates, menu confirmations and translation switching.

## How Spotify and Apple Music integration works

MARATONE plays NetEase, QQ Music and KuGou streams directly, so it can handle videos, beat detection and quality selection itself. Spotify and Apple Music keep playback in their official web players. MARATONE adds visual features locally.

### Why the app uses the web players

- **Apple Music** requires a [developer token](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens) signed with a key from a [paid Apple Developer Program membership](https://developer.apple.com/forums/thread/661313). Shipping the token in a public download would expose it to everyone.
- **Spotify** places individual developers’ apps in development mode. Its [announcement](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security) specifies Premium for the developer and a limit of five authorized users per app. This rules out a public desktop release in that mode.
- Neither service provides the song file with a token. Full tracks use DRM. MARATONE does not circumvent it or use private tokens from the page.

### How the player handles the limits

| Limitation | What MARATONE does |
| --- | --- |
| No suitable API | Runs the official site in WebView2 in the background. Reads visible titles, playback position and lyrics and uses the site’s controls, including repeat. |
| No audio file for beat analysis | Uses [Windows process loopback](https://learn.microsoft.com/windows/win32/api/audioclientactivationparams/ns-audioclientactivationparams-audioclient_process_loopback_params) to analyze only the background player’s output and detect kick and snare hits in memory. It never records, stores or uploads audio. Microsoft specifies build 20348 or later, including all Windows 11 builds. Older systems use a volume meter for a bass pulse and cannot sync videos. |
| No video from the service | Looks up the title and artist on NetEase, then QQ Music if needed. Title, artist and duration must match. Live, remix and a cappella versions are distinct. |
| Unknown video offset | Compares recent beats and sound onsets with the video soundtrack, seeks to the match and saves the offset locally for next time. |

### What a video lookup shares

- The player asks on first playback on these services. It sends no lookup data until you choose 允许查找. Change the setting anytime with 查找 MV above the track list.
- NetEase and QQ Music receive the **titles and artist names** of the current song and visible tracks. They also see your IP address as they would during a website visit.
- Lookups use a separate temporary guest session without your NetEase or QQ Music sign-in. It ends when the app closes. Lookup results stay on this device.

### Remaining limits

- The service controls quality and queuing. You cannot add these tracks to MARATONE’s own queue.
- Muting the service or setting volume to zero leaves no audio to analyze. The rings follow their own rhythm and video sync stops.
- First sync usually takes around 10 seconds and can take 30. `SYNC` means aligned. `FREE` means the video plays without alignment.
- A different recording or edit can leave the video in `FREE`. Rarely, a match lands at the wrong position.
- Obscure tracks and exclusives may have no match. List badges use only title and artist because duration is unavailable there. Playback may produce a different result.
- Signed-out playback may be limited to a roughly 30-second preview. The video aligns to that excerpt.
- Apple Music opens its site for the country your network is in. If your account belongs to another one, MARATONE first moves to the account’s own country. If Apple sends it back, as it does with a foreign account on a network in mainland China, only 30-second samples play and the player says why. Accounts without an active subscription also get samples only.

We tested guest previews on Apple Music. On Spotify’s live site we tested guest browsing, search and controls. A simulated web player playing real songs covered Spotify video, beats and repeat. For Apple Music, position, lyrics, song changes and the change of country after signing in were checked on the live site with a simulated subscription. We have yet to test full-track playback with a real paid account on either service. Please [report issues](https://github.com/yasneg616/maratone/issues).

## QQ Music

- Guests see the first 100 tracks on the hot chart. Open 音乐库 → QQ 音乐官网登录, click 立即登录 and confirm through QQ or WeChat; both kinds of account work. The site window closes by itself afterward. The app attempts to read up to 200 created and 200 saved playlists. Check the site for missing data. Signing out clears only this service’s local session.
- Search for songs, artists and albums. The app labels suggestions when full search is unavailable. For playlists, paste a shared link, or enter a numeric ID and select 歌单.
- Artist pages show popular tracks. Albums load up to 100 songs. Once signed in, add up to 50 songs at a time or remove individual tracks from playlists that QQ Music confirms you own. Use 官网管理 to create, rename or delete account playlists.
- Request standard, extra-high or lossless quality. Access depends on account permissions and the website response. If denied, the app never substitutes a preview or another service. QQ Music provides timed bilingual lyrics.
- `npm run test:qq` uses an isolated profile for the public catalog, muted playback and sign-in page. It simulates signing in with QQ and with WeChat, personal playlists and account isolation without using your regular account.

## KuGou Music

- Guests see the first 100 songs of KuGou’s TOP500. **Free songs** play in full at 128 kbps. About a third of the chart is free. The rest is marked `VIP` and needs an account with a membership. Paid songs are requested the way KuGou’s website does it. This has not been tested with a real member account.
- Open 音乐库 → 酷狗音乐官网登录 and confirm on the website, with the QR code or another way. The window closes by itself. Signing out clears only this service’s local session.
- Search covers songs, artists, albums and playlists, with artist pages, album pages and lyrics.
- **Your own playlists**: KuGou’s website does not show them, so they cannot be synced. Share a playlist in the KuGou app and paste the link, or the whole shared text, into the search box to open it. Save a local copy to keep it. Hearts and playlists stay on this device and never change your KuGou account.
- Songs with a video carry an `MV` mark. KuGou withholds the videos of many new songs from guests. Those songs are treated as having none.
- `npm run test:kugou` uses an isolated profile for the public catalog, muted playback and sign-in page. The account part is simulated without using your regular account.

## NetEase Cloud Music

Select 网易云, open 音乐库 → 网易云官网登录 and confirm in the separate music.163.com window. It closes when the app detects your account. Sign-out clears that session and removes NetEase tracks from the queue. Saved local playlists remain. Guests can browse the hot chart.

- After sign-in or session restore, the deck loads liked songs first, then a nonempty personal playlist, a saved playlist or the hot chart. Playback waits for you. Demo tracks stay out of the service queue.
- Enter a term at the top and press Enter. Browse songs, artists, albums or playlists. Click a song to play, another result to see details, or the play button for popular tracks or the full list. **＋** adds individual songs or groups to a playlist. Playing a NetEase result replaces the queue.
- Original lyrics and translations appear together by default, paired by timestamp. Unmatched lines show only the original.
- Library groups local, created and saved playlists. It loads account playlists on entry. Use 同步歌单 to refresh. Filter playlists at the top right or filter tracks by title, artist or album inside a playlist.
- 新建歌单 defaults to local storage and also offers a private NetEase playlist. 另存到本机 copies a playlist, album or artist’s top tracks. Local copies store track IDs and display metadata only. Playback needs a connection. Audio, credentials and temporary stream links are excluded.
- Use **＋** to add and **−** to remove. Check the destination before confirming. Rename or delete local and ordinary self-created NetEase playlists. Saved playlists are read-only. The liked list cannot be renamed or deleted. The app reads back cloud changes. Check your account if they fail.
- Click artists or albums for details. Switch between lyrics and queue on the deck. Click timed lyrics to seek. Missing artwork or lyrics get a placeholder or message.
- Quality preferences are local. Choose standard, higher, extra-high, lossless or Hi-Res. Where a song does not have the chosen quality, or the account has no right to it, the best one below it is played and the setting stays as it is. Songs with a preview only, or with no rights at all, stop with a message.
- Website interfaces can change. Subscriber playback and account edits depend on permissions. Cloud edits in this section apply only to NetEase tracks.

## Development and testing

```powershell
npm ci
npm start
npm test
```

Set `NETEASE_LIVE=1` before `npm test` to also check the live sign-in page, public playlists, guest restrictions on subscriber tracks and free streams. Personal playlist writes and successful subscriber playback use simulated data and need separate signed-in verification.

`src/main.tsx` manages the queue and `HTMLAudioElement`. The media session controls pass through `desktop/preload.cjs`. The main process validates actions before invoking `desktop/session.ps1` under the local PowerShell execution policy.

Tests use isolated Electron profiles and muted windows. They read the active media session without sending controls to other apps. Audio requests are intercepted by default. Set `SIGNAL_TEST_URL` to a direct playable HTTPS URL for an additional network check. Screenshots go to `test-output/player.png`.
