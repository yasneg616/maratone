# MARATONE

**简体中文** · [English](README.en.md) · [繁體中文](docs/README.zh-TW.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md)

**换个频道，接着听。**

一款会跟着鼓点动的音乐播放器。网易云音乐、QQ 音乐、酷狗音乐、Spotify、Apple Music，还有你自己的音乐文件夹，都在同一个播放台上听。免费下载，不用注册，不收集你的数据。

**[下载 Windows 版](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe)** · [macOS、Linux、Android](#platforms) · [使用说明](docs/GUIDE.md) · [更新记录](https://github.com/yasneg616/maratone/releases)

![环盘视图](design/orbit.webp)

<sub>环盘视图：封面收成圆盘，圆环跟着低音鼓一块块搭起来，重鼓落下时坏一下再复原，歌词写在圆环上。</sub>

## 界面

| 播放台 | 环盘视图 · 按 `O` |
| --- | --- |
| ![播放台](design/deck.jpg) | ![环盘视图](design/ring.jpg) |
| **沉浸模式 · 按 `F`** | **播放序列 · 在环盘里按 `Q`** |
| ![沉浸模式](design/immersive.jpg) | ![播放序列](design/queue.jpg) |
| **音乐库** | **歌词** |
| ![音乐库](design/library.jpg) | ![歌词](design/lyrics.jpg) |

## 能做什么

- **圆环跟着音乐走**：低音鼓装上一块，军鼓打出碎片，装满后换一张新的重来。抓住圆环转动就能定位，还有搓碟声。歌词一句换一个位置。
- **MV 投在拱形屏幕上**：歌曲有 MV 时，沉浸模式会自动把画面和歌对齐。Spotify 和 Apple Music 的歌也能找到 MV。
- **听着不断**：自动改用能播放的最高音质，下一首提前载好，断网恢复后接着播。心动模式会一直加相似的歌。
- **歌词放在哪里都行**：桌面歌词可以放到屏幕的九个位置，字号、对齐和译文都能调。Android 上也能浮在其他应用上面。
- **自己的音乐**：选一个文件夹就进音乐库，自动读出歌名、封面和同名 `.lrc` 歌词，没有网络也能听。支持 MP3、FLAC、WAV、OGG、OPUS、M4A。
- **队列和声音**：队列可以拖动、移除、随机播放，也能定时暂停。有十段均衡器，可以选输出设备。
- **改成你的样子**：八套配色，也可以逐项选色；界面上每个部分都能单独放大缩小。简体中文、繁體中文、English、日本語、한국어。

![改成你的样子](design/colours.jpg)

## 支持的平台

|  | 网易云音乐 | QQ 音乐 | 酷狗音乐 | Spotify | Apple Music |
| --- | --- | --- | --- | --- | --- |
| **系统** | 全部 | 全部 | 全部 | 仅 Windows | 仅 Windows |
| **不登录** | 免费歌曲 | 免费歌曲 | 免费歌曲 | 约 30 秒试听 | 约 30 秒试听 |
| **自己的歌单** | 登录后同步 | 登录后同步 | 用分享链接打开 | 登录后同步 | 登录后同步 |
| **音质** | 标准到 Hi-Res | 标准、极高、无损 | 标准 | 由平台决定 | 由平台决定 |
| **MV** | 有 | 有 | 部分歌曲 | 到网易云和 QQ 音乐查找 | 到网易云和 QQ 音乐查找 |
| **心动模式** | 有 | 有 | 有 | 没有 | 没有 |

付费歌曲需要登录有会员的账号。每个平台各自保留推荐、最近播放和上次听到的位置。Spotify 和 Apple Music 用的是官方网页播放器，[限制和做法写在使用说明里](docs/GUIDE.md#spotify-与-apple-music限制和解决办法)。

<a id="platforms"></a>

## 下载

| 系统 | 安装包 | 怎么装 |
| --- | --- | --- |
| **Windows** 10 / 11 x64 | [MARATONE.exe](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) | 双击启动，不用安装 |
| **macOS** Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-arm64.dmg) | 打开后把 MARATONE 拖进「应用程序」 |
| **macOS** Intel | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-x64.dmg) | 打开后把 MARATONE 拖进「应用程序」 |
| **Linux** x64 | [AppImage](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-linux-x64.tar.gz) | 加上执行权限后双击，或解压 tar.gz |
| **Android** 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-android.apk) | 在手机上打开安装 |

**macOS、Linux 和 Android 还是测试版**，可能会遇到问题。

- **Windows** 版没有签名，第一次打开时系统可能会拦一下，点「更多信息」→「仍要运行」。Spotify 和 Apple Music 需要 WebView2 Runtime 和 .NET Framework 4.8。
- **macOS** 版也没有签名，第一次打开要到「系统设置 › 隐私与安全性」里允许。
- **Android** 从 v0.8.4 或更早的版本更新，要先卸载一次，会清除登录状态和本机歌单；之后的版本直接覆盖安装。
- **更新**：Windows 版在「设置 › 关于与更新」里点一下就行，其他系统会提示有新版本。

[Windows 校验值](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS.txt) · [其他系统校验值](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS-test.txt)

![Android](design/android.jpg)

## 开始听

1. 第一次打开时选一种方式：先听热歌榜（不用账号）、登录自己的平台，或选一个音乐文件夹。
2. 想换平台，点右上角的双箭头（手机上在「更多」里）。想打开别人分享的歌单，把链接粘贴到搜索框。
3. 把画面中间的方块往左拉，就是环盘视图。

| 按键 | 作用 |
| --- | --- |
| `空格` | 播放、暂停 |
| `←` `→` | 环盘和沉浸模式里切歌 |
| `↑` `↓` | 音量 |
| `1` `2` `3` `4` | 播放台、音乐库、音源通道、添加音频 |
| `Esc` | 返回 |
| `/` | 搜索 |
| `O` | 环盘视图 |
| `Q` | 环盘里的播放序列 |
| `F` | 沉浸模式 |
| `V` | 沉浸模式里开关 MV |
| `L` | 桌面歌词 |
| `,` | 设置 |

## 常见问题

**圆环和动画都不动**

多半是 Windows 的「动画效果」关着。播放时点「让播放器动起来」，或到「设置 › 外观」打开「系统关掉了动画，这里仍然播放」。

**觉得圆环闪得太多**

关掉「设置 › 外观 › 界面动效」就没有故障，圆环照样跟着鼓点走。「圆环律动幅度」选「小」会更安静。

**提示歌曲不能播放**

这首歌需要会员或在你的地区没有版权。检查登录状态和会员，播放器不会绕过平台的限制。

**Apple Music 只有 30 秒**

没有登录、没有订阅，或者账号和网络不在同一个地区时，Apple 只给试听。

**能用酷狗概念版的会员吗**

不打算支持。要冒充概念版的 App 去登录和领会员，可能会影响你的账号。

还有问题，在播放器里点「设置 › 关于与更新 › 反馈问题」，会自动填好版本和最近的错误；也可以直接[提 Issue](https://github.com/yasneg616/maratone/issues)。画面上的错误代码见[错误代码表](docs/ERRORS.md)。

## 隐私

MARATONE 没有自己的服务器。登录在各平台的官网窗口里完成，登录状态、歌单和播放记录只存在你的设备上。除了你正在用的平台，播放器只会连 GitHub 查新版本，可以在设置里关掉。为 Spotify 和 Apple Music 查找 MV 时，会把歌名和歌手发给网易云音乐和 QQ 音乐，第一次会先问你。

## 从源码运行

```powershell
npm ci
npm start
```

需要 Node.js 24。打包、测试和各平台的细节见[使用说明](docs/GUIDE.md#开发和验证)。

## 宣传片

[![MARATONE — STAY · 52 秒 · 59.7 MiB](design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

<sub>MARATONE — STAY · 52 秒 · 59.7 MiB</sub>

---

<sub>独立项目，与各音乐平台无官方关联，平台名称和标志属于各自的公司。能播放什么取决于你的账号、地区和平台的规则。截图里的歌曲和歌手是虚构的。</sub>
