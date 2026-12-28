# MARATONE

[简体中文](../README.md) · [English](../README.en.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md)

**換個頻道，接著聽。**

一款會跟著鼓點動的音樂播放器。網易雲音樂、QQ 音樂、酷狗音樂、Spotify、Apple Music，還有你自己的音樂資料夾，都在同一個播放台上聽。免費下載，不用註冊，不收集你的資料。

**[下載 Windows 版](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe)** · [macOS、Linux、Android](#platforms) · [使用說明](GUIDE.zh-TW.md) · [更新紀錄](https://github.com/yasneg616/maratone/releases)

![環盤視圖](../design/orbit.webp)

<sub>環盤視圖：封面收成圓盤，圓環跟著大鼓一塊塊搭起來，重鼓落下時壞一下再復原，歌詞寫在圓環上。</sub>

## 介面

| 播放台 | 環盤視圖 · 按 `O` |
| --- | --- |
| ![播放台](../design/deck.jpg) | ![環盤視圖](../design/ring.jpg) |
| **沉浸模式 · 按 `F`** | **播放序列 · 在環盤裡按 `Q`** |
| ![沉浸模式](../design/immersive.jpg) | ![播放序列](../design/queue.jpg) |
| **音樂庫** | **歌詞** |
| ![音樂庫](../design/library.jpg) | ![歌詞](../design/lyrics.jpg) |

## 能做什麼

- **圓環跟著音樂走**：大鼓裝上一塊，小鼓打出碎片，裝滿後換一張新的重來。抓住圓環轉動就能定位，還有搓盤聲。歌詞一句換一個位置。
- **MV 投在拱形螢幕上**：歌曲有 MV 時，沉浸模式會自動把畫面和歌對齊。Spotify 和 Apple Music 的歌也能找到 MV。
- **聽著不斷**：自動改用能播放的最高音質，下一首提前載好，斷網恢復後接著播。心動模式會一直加相似的歌。
- **歌詞放在哪裡都行**：桌面歌詞可以放到螢幕的九個位置，字級、對齊和譯文都能調。Android 上也能浮在其他 App 上面。
- **自己的音樂**：選一個資料夾就進音樂庫，自動讀出歌名、封面和同名 `.lrc` 歌詞，沒有網路也能聽。支援 MP3、FLAC、WAV、OGG、OPUS、M4A。
- **佇列和聲音**：佇列可以拖動、移除、隨機播放，也能定時暫停。有十段等化器，可以選輸出裝置。
- **改成你的樣子**：八套配色，也可以逐項選色；介面上每個部分都能單獨放大縮小。简体中文、繁體中文、English、日本語、한국어。

![改成你的樣子](../design/colours.jpg)

## 支援的平台

|  | 網易雲音樂 | QQ 音樂 | 酷狗音樂 | Spotify | Apple Music |
| --- | --- | --- | --- | --- | --- |
| **系統** | 全部 | 全部 | 全部 | 僅 Windows | 僅 Windows |
| **不登入** | 免費歌曲 | 免費歌曲 | 免費歌曲 | 約 30 秒試聽 | 約 30 秒試聽 |
| **自己的歌單** | 登入後同步 | 登入後同步 | 用分享連結開啟 | 登入後同步 | 登入後同步 |
| **音質** | 標準到 Hi-Res | 標準、極高、無損 | 標準 | 由平台決定 | 由平台決定 |
| **MV** | 有 | 有 | 部分歌曲 | 到網易雲和 QQ 音樂查找 | 到網易雲和 QQ 音樂查找 |
| **心動模式** | 有 | 有 | 有 | 沒有 | 沒有 |

付費歌曲需要登入有會員的帳號。每個平台各自保留推薦、最近播放和上次聽到的位置。Spotify 和 Apple Music 用的是官方網頁播放器，[限制和做法寫在使用說明裡](GUIDE.zh-TW.md#spotify-與-apple-music限制和解決辦法)。

<a id="platforms"></a>

## 下載

| 系統 | 安裝檔 | 怎麼裝 |
| --- | --- | --- |
| **Windows** 10 / 11 x64 | [MARATONE.exe](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) | 按兩下啟動，不用安裝 |
| **macOS** Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-arm64.dmg) | 打開後把 MARATONE 拖進「應用程式」 |
| **macOS** Intel | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-x64.dmg) | 打開後把 MARATONE 拖進「應用程式」 |
| **Linux** x64 | [AppImage](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-linux-x64.tar.gz) | 加上執行權限後按兩下，或解壓縮 tar.gz |
| **Android** 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-android.apk) | 在手機上開啟安裝 |

**macOS、Linux 和 Android 還是測試版**，可能會遇到問題。

- **Windows** 版沒有簽章，第一次開啟時系統可能會擋一下，點「其他資訊」→「仍要執行」。Spotify 和 Apple Music 需要 WebView2 Runtime 和 .NET Framework 4.8。
- **macOS** 版也沒有簽章，第一次開啟要到「系統設定 › 隱私權與安全性」裡允許。
- **Android** 從 v0.8.4 或更早的版本更新，要先解除安裝一次，會清除登入狀態和本機歌單；之後的版本直接覆蓋安裝。
- **更新**：Windows 版在「設定 › 關於與更新」裡點一下就行，其他系統會提示有新版本。

[Windows 雜湊值](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS.txt) · [其他系統雜湊值](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS-test.txt)

![Android](../design/android.jpg)

## 開始聽

1. 第一次開啟時選一種方式：先聽熱歌榜（不用帳號）、登入自己的平台，或選一個音樂資料夾。
2. 想換平台，點右上角的雙箭頭（手機上在「更多」裡）。想開啟別人分享的歌單，把連結貼到搜尋框。
3. 把畫面中間的方塊往左拉，就是環盤視圖。

| 按鍵 | 作用 |
| --- | --- |
| `空白鍵` | 播放、暫停 |
| `←` `→` | 環盤和沉浸模式裡切歌 |
| `↑` `↓` | 音量 |
| `1` `2` `3` `4` | 播放台、音樂庫、音源通道、新增音訊 |
| `Esc` | 返回 |
| `/` | 搜尋 |
| `O` | 環盤視圖 |
| `Q` | 環盤裡的播放序列 |
| `F` | 沉浸模式 |
| `V` | 沉浸模式裡開關 MV |
| `L` | 桌面歌詞 |
| `,` | 設定 |

## 常見問題

**圓環和動畫都不動**

多半是 Windows 的「動畫效果」關著。播放時點「讓播放器動起來」，或到「設定 › 外觀」打開「系統關掉了動畫，這裡仍然播放」。

**覺得圓環閃得太多**

關掉「設定 › 外觀 › 介面動效」就沒有故障，圓環照樣跟著鼓點走。「圓環律動幅度」選「小」會更安靜。

**提示歌曲不能播放**

這首歌需要會員，或在你的地區沒有版權。檢查登入狀態和會員，播放器不會繞過平台的限制。

**Apple Music 只有 30 秒**

沒有登入、沒有訂閱，或者帳號和網路不在同一個地區時，Apple 只給試聽。

**能用酷狗概念版的會員嗎**

不打算支援。要冒充概念版的 App 去登入和領會員，可能會影響你的帳號。

還有問題，在播放器裡點「設定 › 關於與更新 › 回報問題」，會自動填好版本和最近的錯誤；也可以直接[提 Issue](https://github.com/yasneg616/maratone/issues)。畫面上的錯誤代碼見[錯誤代碼表](ERRORS.md)（簡體中文）。

## 隱私

MARATONE 沒有自己的伺服器。登入在各平台的官網視窗裡完成，登入狀態、歌單和播放紀錄只存在你的裝置上。除了你正在用的平台，播放器只會連 GitHub 查新版本，可以在設定裡關掉。為 Spotify 和 Apple Music 查找 MV 時，會把歌名和歌手發給網易雲音樂和 QQ 音樂，第一次會先問你。

## 從原始碼執行

```powershell
npm ci
npm start
```

需要 Node.js 24。打包、測試和各平台的細節見[使用說明](GUIDE.zh-TW.md#開發和驗證)。

## 宣傳片

[![MARATONE — STAY · 52 秒 · 59.7 MiB](../design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

<sub>MARATONE — STAY · 52 秒 · 59.7 MiB</sub>

---

<sub>獨立專案，與各音樂平台無官方關聯，平台名稱和標誌屬於各自的公司。能播放什麼取決於你的帳號、地區和平台的規則。截圖裡的歌曲和歌手是虛構的。</sub>
