# MARATONE

[简体中文](README.md) · **English** · [繁體中文](docs/README.zh-TW.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md)

**Switch stations. Keep listening.**

A music player that moves with the drums. NetEase Cloud Music, QQ Music, KuGou Music, Spotify, Apple Music and your own music folders, all on one deck. Free to download, no sign-up, and it collects nothing about you.

**[Download for Windows](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe)** · [macOS, Linux, Android](#platforms) · [User guide](docs/GUIDE.en.md) · [Release notes](https://github.com/yasneg616/maratone/releases)

![Orbit view](design/en/orbit.webp)

<sub>Orbit view: the cover gathers into a disc, the bass drum builds the ring piece by piece, a heavy hit breaks the picture for a moment, and the lyrics are written on the ring.</sub>

## What it looks like

| Deck | Orbit view · `O` |
| --- | --- |
| ![Deck](design/en/deck.jpg) | ![Orbit view](design/en/ring.jpg) |
| **Immersive mode · `F`** | **Queue · `Q` in Orbit view** |
| ![Immersive mode](design/en/immersive.jpg) | ![Queue](design/en/queue.jpg) |
| **Library** | **Lyrics** |
| ![Library](design/en/library.jpg) | ![Lyrics](design/en/lyrics.jpg) |

## What it does

- **A ring that follows the music**: The bass drum adds a slab, the snare chips off splinters, and a full ring starts over with a new layout. Turn the ring to seek, with the sound of a scratched record. Every line of the lyrics gets a new place.
- **Music videos on a curved screen**: If a song has a video, Immersive mode lines it up with the music by itself. It finds videos for songs on Spotify and Apple Music too.
- **No gaps**: The player picks the best quality that can be played, loads the next song ahead, and goes on by itself when a lost connection comes back. Pulse mode keeps adding similar songs.
- **Lyrics where you want them**: Put desktop lyrics at any of nine places on the screen and choose their size, alignment and translation. On Android they float over other apps.
- **Your own music**: Pick a folder and it is in the library, with titles, covers and matching `.lrc` lyrics, also without a network. MP3, FLAC, WAV, OGG, OPUS and M4A.
- **Queue and sound**: Drag songs to another place, take them out, play at random, or set a sleep timer. There is a ten-band equalizer and a choice of output device.
- **Make it yours**: Eight colour sets, or a colour for each part, and a size for every element on the screen. In 简体中文, 繁體中文, English, 日本語 and 한국어.

![Make it yours](design/en/colours.jpg)

## Supported services

|  | NetEase | QQ Music | KuGou | Spotify | Apple Music |
| --- | --- | --- | --- | --- | --- |
| **Systems** | All | All | All | Windows only | Windows only |
| **Not signed in** | Free songs | Free songs | Free songs | About 30 s previews | About 30 s previews |
| **Your playlists** | Sync after sign-in | Sync after sign-in | Open by shared link | Sync after sign-in | Sync after sign-in |
| **Quality** | Standard to Hi-Res | Standard, high, lossless | Standard | Up to the service | Up to the service |
| **Videos** | Yes | Yes | Some songs | Looked up on NetEase and QQ Music | Looked up on NetEase and QQ Music |
| **Pulse mode** | Yes | Yes | Yes | No | No |

Paid songs need an account with a membership. Each service keeps its own picks, history and playback position. Spotify and Apple Music play in their official web players; the [user guide explains the limits](docs/GUIDE.en.md#how-spotify-and-apple-music-integration-works).

<a id="platforms"></a>

## Download

| System | Package | How to install |
| --- | --- | --- |
| **Windows** 10 / 11 x64 | [MARATONE.exe](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) | Double-click to start, nothing to install |
| **macOS** Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-arm64.dmg) | Open it and drag MARATONE to Applications |
| **macOS** Intel | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-x64.dmg) | Open it and drag MARATONE to Applications |
| **Linux** x64 | [AppImage](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-linux-x64.tar.gz) | Make it executable and double-click, or unpack the tar.gz |
| **Android** 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-android.apk) | Open it on your phone |

**The macOS, Linux and Android versions are still in testing** and may have problems.

- **Windows**: the app is not signed, so Windows may stop it the first time. Choose **More info → Run anyway**. Spotify and Apple Music need WebView2 Runtime and .NET Framework 4.8.
- **macOS**: the app is not signed either. Allow it once under **System Settings › Privacy & Security**.
- **Android**: to update from v0.8.4 or older, uninstall it once, which clears your sign-ins and local playlists. Later versions install over each other.
- **Updates**: on Windows, one click under **Settings › About and updates**. On other systems the player tells you when there is a new version.

[Windows checksum](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS.txt) · [Checksums for other systems](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS-test.txt)

![Android](design/android.jpg)

## Start listening

1. The first time, choose how to begin: play the top tracks (no account needed), sign in to a service, or pick a music folder.
2. To change the service, click the double arrows at the top right (on a phone: under More). To open a shared playlist, paste its link into the search box.
3. Pull the square in the middle of the window to the left. That is Orbit view.

| Key | What it does |
| --- | --- |
| `Space` | Play or pause |
| `←` `→` | Previous or next song in Orbit view and Immersive mode |
| `↑` `↓` | Volume |
| `1` `2` `3` `4` | Deck, Library, Sources, Add audio |
| `Esc` | Back |
| `/` | Search |
| `O` | Orbit view |
| `Q` | Queue in Orbit view |
| `F` | Immersive mode |
| `V` | Video on or off in Immersive mode |
| `L` | Desktop lyrics |
| `,` | Settings |

## Questions

**The ring and the animations stand still**

Animation effects are probably off in Windows. Click **Let the player move** while a song plays, or turn on **Move although the system has animations off** under **Settings › Look**.

**The ring flashes too much**

Turn off **Interface effects** under **Settings › Look**. The glitches are gone, and the ring still follows the drums. A small **Ring movement** is calmer still.

**A song cannot be played**

It needs a membership, or it is not licensed where you are. Check your sign-in and membership. The player does not get around the limits of a service.

**Apple Music stops after 30 seconds**

Apple only gives previews when you are not signed in, have no subscription, or your account belongs to another country than your network.

**Can I use my KuGou Concept Edition membership?**

No, and this is not planned. The player would have to pose as that app to sign in and claim the membership, which could put your account at risk.

For anything else, open **Settings › About and updates › Report a problem**. It fills in the version and the latest errors for you. You can also [open an issue](https://github.com/yasneg616/maratone/issues). Error codes are listed in the [table of error codes](docs/ERRORS.md) (in Chinese).

## Privacy

MARATONE has no server of its own. You sign in on the official website of each service, and your sign-ins, playlists and history stay on your device. Apart from the service you are using, the player only asks GitHub for new versions, and you can turn that off. To find videos for Spotify and Apple Music it sends the title and the artist to NetEase and QQ Music, and asks you before the first time.

## Run from source

```powershell
npm ci
npm start
```

You need Node.js 24. Packaging, tests and details for each system are in the [user guide](docs/GUIDE.en.md#development-and-testing).

## Trailer

[![MARATONE — STAY · 52 seconds · 59.7 MiB](design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

<sub>MARATONE — STAY · 52 seconds · 59.7 MiB</sub>

---

<sub>An independent project with no official connection to any music service. Names and logos belong to their companies. What you can play depends on your account, your region and the rules of the service. The songs and artists in the pictures are made up.</sub>
