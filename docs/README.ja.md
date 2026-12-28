# MARATONE

[简体中文](../README.md) · [English](../README.en.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md)

**チャンネルを変えて、続きを聴こう。**

ドラムに合わせて動く音楽プレーヤーです。NetEase Cloud Music（网易云音乐）、QQ Music、KuGou Music（酷狗音乐）、Spotify、Apple Music、そして自分の音楽フォルダーを、ひとつの画面で聴けます。無料でダウンロードでき、登録は不要、データも収集しません。

**[Windows 版をダウンロード](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe)** · [macOS・Linux・Android](#platforms) · [使い方](GUIDE.ja.md) · [更新履歴](https://github.com/yasneg616/maratone/releases)

![リング表示](../design/en/orbit.webp)

<sub>リング表示：ジャケットが円盤に縮まり、バスドラムに合わせてリングが 1 枚ずつ組み上がります。強いドラムで一瞬乱れて元に戻り、歌詞はリングの上に書かれます。</sub>

## 画面

| 再生画面 | リング表示 · `O` |
| --- | --- |
| ![再生画面](../design/en/deck.jpg) | ![リング表示](../design/en/ring.jpg) |
| **没入モード · `F`** | **キュー · リング表示で `Q`** |
| ![没入モード](../design/en/immersive.jpg) | ![キュー](../design/en/queue.jpg) |
| **ライブラリ** | **歌詞** |
| ![ライブラリ](../design/en/library.jpg) | ![歌詞](../design/en/lyrics.jpg) |

## できること

- **音楽に合わせて動くリング**：バスドラムで 1 枚増え、スネアで破片が散り、埋まると新しい配置でやり直します。リングを回すと再生位置が動き、スクラッチ音も鳴ります。歌詞は 1 行ごとに場所が変わります。
- **曲面スクリーンの MV**：MV のある曲は、没入モードで映像と曲を自動的に合わせて再生します。Spotify と Apple Music の曲の MV も探せます。
- **途切れない再生**：再生できるいちばん良い音質を自動で選び、次の曲を先に読み込み、切れた接続が戻ると続きから再生します。ときめきモードは似た曲を追加し続けます。
- **歌詞は好きな場所に**：デスクトップ歌詞は画面の 9 つの位置に置け、文字サイズ、配置、訳を選べます。Android では他のアプリの上に浮かびます。
- **自分の音楽**：フォルダーを選ぶだけでライブラリに入り、曲名、ジャケット、同名の `.lrc` 歌詞を読み込みます。オフラインでも聴けます。MP3、FLAC、WAV、OGG、OPUS、M4A に対応。
- **キューと音**：曲をドラッグで並べ替え、削除、シャッフル再生、スリープタイマー。10 バンドのイコライザーと出力デバイスの選択もあります。
- **自分好みに**：8 種類の配色、または部分ごとの色。画面の要素はひとつずつ大きさを変えられます。简体中文、繁體中文、English、日本語、한국어。

![自分好みに](../design/en/colours.jpg)

## 対応サービス

|  | NetEase | QQ Music | KuGou | Spotify | Apple Music |
| --- | --- | --- | --- | --- | --- |
| **OS** | すべて | すべて | すべて | Windows のみ | Windows のみ |
| **ログインなし** | 無料の曲 | 無料の曲 | 無料の曲 | 約 30 秒の試聴 | 約 30 秒の試聴 |
| **自分のプレイリスト** | ログイン後に同期 | ログイン後に同期 | 共有リンクで開く | ログイン後に同期 | ログイン後に同期 |
| **音質** | 標準〜Hi-Res | 標準・高音質・ロスレス | 標準 | サービス次第 | サービス次第 |
| **MV** | あり | あり | 一部の曲 | NetEase と QQ Music で検索 | NetEase と QQ Music で検索 |
| **ときめきモード** | あり | あり | あり | なし | なし |

有料の曲には会員アカウントでのログインが必要です。おすすめ、履歴、再生位置はサービスごとに保存されます。Spotify と Apple Music は公式の Web プレーヤーで再生します。[制限については使い方](GUIDE.ja.md#spotify-と-apple-music-の仕組みと制限)をご覧ください。

<a id="platforms"></a>

## ダウンロード

| OS | ファイル | インストール |
| --- | --- | --- |
| **Windows** 10 / 11 x64 | [MARATONE.exe](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) | ダブルクリックで起動。インストール不要 |
| **macOS** Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-arm64.dmg) | 開いて MARATONE を「アプリケーション」へドラッグ |
| **macOS** Intel | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-x64.dmg) | 開いて MARATONE を「アプリケーション」へドラッグ |
| **Linux** x64 | [AppImage](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-linux-x64.tar.gz) | 実行権限を付けてダブルクリック、または tar.gz を展開 |
| **Android** 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-android.apk) | スマートフォンで開いてインストール |

**macOS、Linux、Android 版はまだテスト中**で、問題が起きることがあります。

- **Windows**：署名がないため、初回に Windows が止めることがあります。「詳細情報」→「実行」を選んでください。Spotify と Apple Music には WebView2 Runtime と .NET Framework 4.8 が必要です。
- **macOS**：こちらも署名がありません。初回は「システム設定 › プライバシーとセキュリティ」で許可してください。
- **Android**：v0.8.4 以前からの更新は、一度アンインストールが必要です。ログイン状態と端末内のプレイリストは消えます。以降の版はそのまま上書きできます。
- **更新**：Windows 版は「設定 › 情報と更新」からワンクリック。他の OS では新しい版があると知らせます。

[Windows のチェックサム](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS.txt) · [他の OS のチェックサム](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS-test.txt)

![Android](../design/android.jpg)

## 聴きはじめる

1. 初回に始め方を選びます。人気曲を聴く（アカウント不要）、サービスにログインする、音楽フォルダーを選ぶ、の 3 つです。
2. サービスの切り替えは右上の二重矢印（スマートフォンでは「その他」）から。共有されたプレイリストは、リンクを検索欄に貼り付けると開きます。
3. 画面中央の四角を左へ引くと、リング表示になります。

| キー | 動作 |
| --- | --- |
| `Space` | 再生・一時停止 |
| `←` `→` | リング表示と没入モードで前の曲・次の曲 |
| `↑` `↓` | 音量 |
| `1` `2` `3` `4` | 再生、ライブラリ、音源、音源追加 |
| `Esc` | 戻る |
| `/` | 検索 |
| `O` | リング表示 |
| `Q` | リング表示のキュー |
| `F` | 没入モード |
| `V` | 没入モードの MV を切り替え |
| `L` | デスクトップ歌詞 |
| `,` | 設定 |

## よくある質問

**リングもアニメーションも動かない**

Windows の「アニメーション効果」がオフになっていることがほとんどです。再生中に「プレーヤーを動かす」を押すか、「設定 › 外観」で「システムのアニメーションがオフでも動かす」をオンにしてください。

**リングの点滅が気になる**

「設定 › 外観 › 画面の演出」をオフにするとグリッチは出なくなり、リングはドラムに合わせて動き続けます。「リングの動きの大きさ」を小にすると、さらに穏やかになります。

**曲が再生できない**

会員限定か、お住まいの地域では配信されていない曲です。ログイン状態と会員資格を確認してください。サービスの制限を回避することはありません。

**Apple Music が 30 秒で終わる**

ログインしていない、購読していない、またはアカウントとネットワークの国が違う場合、Apple は試聴だけを返します。

**KuGou コンセプト版（酷狗概念版）の会員は使える？**

対応の予定はありません。そのアプリになりすましてログインや会員特典の受け取りをすることになり、アカウントに影響するおそれがあるためです。

その他の問題は「設定 › 情報と更新 › 問題を報告」からどうぞ。バージョンと最近のエラーが自動で入ります。[Issue](https://github.com/yasneg616/maratone/issues) に直接書いてもかまいません。エラーコードは[一覧](ERRORS.md)（中国語）にあります。

## プライバシー

MARATONE は独自のサーバーを持ちません。ログインは各サービスの公式サイトで行い、ログイン状態、プレイリスト、履歴は端末の中だけに保存されます。使用中のサービス以外に接続するのは、新しい版を確認する GitHub だけで、設定でオフにできます。Spotify と Apple Music の MV を探すときは、曲名とアーティスト名を NetEase と QQ Music に送ります。初回は必ず確認します。

## ソースから実行

```powershell
npm ci
npm start
```

Node.js 24 が必要です。パッケージ作成、テスト、OS ごとの詳細は[使い方](GUIDE.ja.md#開発とテスト)をご覧ください。

## 紹介動画

[![MARATONE — STAY · 52 秒 · 59.7 MiB](../design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

<sub>MARATONE — STAY · 52 秒 · 59.7 MiB</sub>

---

<sub>独立したプロジェクトで、各音楽サービスとの公式な関係はありません。名称とロゴは各社のものです。再生できる曲は、アカウント、地域、サービスの規則によって異なります。画像の曲名とアーティスト名は架空のものです。</sub>
