# MARATONE

[简体中文](../README.md) · [English](../README.en.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어**

**채널을 바꿔도 음악은 듣던 곳부터.**

드럼에 맞춰 움직이는 음악 플레이어입니다. NetEase Cloud Music(网易云音乐), QQ Music, KuGou Music(酷狗音乐), Spotify, Apple Music과 내 음악 폴더를 한 화면에서 들을 수 있습니다. 무료로 내려받고, 가입이 필요 없으며, 데이터를 수집하지 않습니다.

**[Windows용 다운로드](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe)** · [macOS · Linux · Android](#platforms) · [사용 설명서](GUIDE.ko.md) · [업데이트 기록](https://github.com/yasneg616/maratone/releases)

![링 보기](../design/en/orbit.webp)

<sub>링 보기: 커버가 원반으로 모이고, 베이스 드럼에 맞춰 링이 한 조각씩 채워집니다. 강한 드럼에서는 화면이 잠깐 깨졌다가 돌아오고, 가사는 링 위에 쓰입니다.</sub>

## 화면

| 플레이어 | 링 보기 · `O` |
| --- | --- |
| ![플레이어](../design/en/deck.jpg) | ![링 보기](../design/en/ring.jpg) |
| **몰입 모드 · `F`** | **대기열 · 링 보기에서 `Q`** |
| ![몰입 모드](../design/en/immersive.jpg) | ![대기열](../design/en/queue.jpg) |
| **보관함** | **가사** |
| ![보관함](../design/en/library.jpg) | ![가사](../design/en/lyrics.jpg) |

## 할 수 있는 일

- **음악을 따라가는 링**: 베이스 드럼마다 한 조각이 붙고, 스네어에는 파편이 튀며, 다 차면 새 배치로 다시 시작합니다. 링을 돌리면 재생 위치가 움직이고 스크래치 소리도 납니다. 가사는 한 줄마다 자리가 바뀝니다.
- **곡면 화면의 MV**: MV가 있는 곡은 몰입 모드에서 영상과 노래를 자동으로 맞춰 재생합니다. Spotify와 Apple Music 곡의 MV도 찾아 줍니다.
- **끊기지 않는 재생**: 재생할 수 있는 가장 좋은 음질을 자동으로 고르고, 다음 곡을 미리 불러오며, 끊긴 네트워크가 돌아오면 이어서 재생합니다. 설렘 모드는 비슷한 곡을 계속 추가합니다.
- **가사는 원하는 곳에**: 바탕화면 가사를 화면의 아홉 위치에 놓고 크기, 정렬, 번역을 고를 수 있습니다. Android에서는 다른 앱 위에 떠 있습니다.
- **내 음악**: 폴더를 고르면 보관함에 들어가고 제목, 커버, 같은 이름의 `.lrc` 가사를 읽습니다. 네트워크 없이도 들을 수 있습니다. MP3, FLAC, WAV, OGG, OPUS, M4A를 지원합니다.
- **대기열과 소리**: 곡을 끌어서 옮기거나 빼고, 무작위로 재생하고, 취침 타이머를 맞출 수 있습니다. 10밴드 이퀄라이저와 출력 장치 선택도 있습니다.
- **내 취향대로**: 여덟 가지 색상 조합, 또는 부분마다 다른 색. 화면의 모든 요소는 크기를 따로 바꿀 수 있습니다. 简体中文, 繁體中文, English, 日本語, 한국어.

![내 취향대로](../design/en/colours.jpg)

## 지원하는 서비스

|  | NetEase | QQ Music | KuGou | Spotify | Apple Music |
| --- | --- | --- | --- | --- | --- |
| **운영체제** | 모두 | 모두 | 모두 | Windows만 | Windows만 |
| **로그인 없이** | 무료 곡 | 무료 곡 | 무료 곡 | 약 30초 미리 듣기 | 약 30초 미리 듣기 |
| **내 재생목록** | 로그인 후 동기화 | 로그인 후 동기화 | 공유 링크로 열기 | 로그인 후 동기화 | 로그인 후 동기화 |
| **음질** | 표준~Hi-Res | 표준, 고음질, 무손실 | 표준 | 서비스가 결정 | 서비스가 결정 |
| **MV** | 있음 | 있음 | 일부 곡 | NetEase와 QQ Music에서 검색 | NetEase와 QQ Music에서 검색 |
| **설렘 모드** | 있음 | 있음 | 있음 | 없음 | 없음 |

유료 곡은 멤버십이 있는 계정으로 로그인해야 합니다. 추천, 재생 기록, 듣던 위치는 서비스마다 따로 보관합니다. Spotify와 Apple Music은 공식 웹 플레이어로 재생하며, [제약은 사용 설명서](GUIDE.ko.md#spotify와-apple-music의-작동-방식과-제약)에 정리했습니다.

<a id="platforms"></a>

## 다운로드

| 운영체제 | 파일 | 설치 방법 |
| --- | --- | --- |
| **Windows** 10 / 11 x64 | [MARATONE.exe](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE.exe) | 두 번 클릭하면 실행, 설치 불필요 |
| **macOS** Apple Silicon | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-arm64.dmg) | 열어서 MARATONE을 응용 프로그램 폴더로 드래그 |
| **macOS** Intel | [DMG](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-macos-x64.dmg) | 열어서 MARATONE을 응용 프로그램 폴더로 드래그 |
| **Linux** x64 | [AppImage](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-x86_64.AppImage) · [tar.gz](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-linux-x64.tar.gz) | 실행 권한을 주고 두 번 클릭하거나 tar.gz 압축 풀기 |
| **Android** 8.0+ | [APK](https://github.com/yasneg616/maratone/releases/latest/download/MARATONE-android.apk) | 휴대폰에서 열어 설치 |

**macOS, Linux, Android 버전은 아직 테스트 중**이라 문제가 생길 수 있습니다.

- **Windows**: 서명이 없어 처음 실행할 때 Windows가 막을 수 있습니다. 「추가 정보」 → 「실행」을 누르세요. Spotify와 Apple Music에는 WebView2 Runtime과 .NET Framework 4.8이 필요합니다.
- **macOS**: 역시 서명이 없습니다. 처음에는 「시스템 설정 › 개인정보 보호 및 보안」에서 허용하세요.
- **Android**: v0.8.4 이하에서 업데이트하려면 한 번 삭제해야 하며, 로그인 상태와 기기 내 재생목록이 지워집니다. 이후 버전은 바로 덮어써 설치합니다.
- **업데이트**: Windows는 「설정 › 정보와 업데이트」에서 한 번만 누르면 됩니다. 다른 운영체제에서는 새 버전이 나오면 알려 줍니다.

[Windows 체크섬](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS.txt) · [다른 운영체제 체크섬](https://github.com/yasneg616/maratone/releases/latest/download/SHA256SUMS-test.txt)

![Android](../design/android.jpg)

## 듣기 시작하기

1. 처음 열 때 시작 방법을 고릅니다. 인기곡 듣기(계정 불필요), 서비스에 로그인, 음악 폴더 선택 중 하나입니다.
2. 서비스를 바꾸려면 오른쪽 위의 이중 화살표(휴대폰에서는 더 보기)를 누르세요. 공유받은 재생목록은 링크를 검색창에 붙여 넣으면 열립니다.
3. 화면 가운데 네모를 왼쪽으로 당기면 링 보기가 됩니다.

| 키 | 기능 |
| --- | --- |
| `Space` | 재생, 일시 정지 |
| `←` `→` | 링 보기와 몰입 모드에서 이전 곡, 다음 곡 |
| `↑` `↓` | 음량 |
| `1` `2` `3` `4` | 플레이어, 보관함, 음원, 오디오 추가 |
| `Esc` | 뒤로 |
| `/` | 검색 |
| `O` | 링 보기 |
| `Q` | 링 보기의 대기열 |
| `F` | 몰입 모드 |
| `V` | 몰입 모드에서 MV 켜기, 끄기 |
| `L` | 바탕화면 가사 |
| `,` | 설정 |

## 자주 묻는 질문

**링과 애니메이션이 움직이지 않아요**

대부분 Windows의 「애니메이션 효과」가 꺼져 있을 때입니다. 재생 중에 「플레이어 움직이기」를 누르거나, 「설정 › 모양」에서 「시스템 애니메이션이 꺼져 있어도 움직이기」를 켜세요.

**링이 너무 번쩍여요**

「설정 › 모양 › 화면 효과」를 끄면 글리치가 사라지고 링은 계속 드럼을 따라갑니다. 「링 움직임 크기」를 작게 하면 더 차분해집니다.

**곡이 재생되지 않아요**

멤버십이 필요하거나 내 지역에서 제공되지 않는 곡입니다. 로그인 상태와 멤버십을 확인하세요. 플레이어는 서비스의 제한을 우회하지 않습니다.

**Apple Music이 30초만 나와요**

로그인하지 않았거나, 구독이 없거나, 계정과 네트워크의 국가가 다르면 Apple은 미리 듣기만 제공합니다.

**KuGou 콘셉트 버전(酷狗概念版) 멤버십을 쓸 수 있나요?**

지원할 계획이 없습니다. 그 앱인 것처럼 로그인하고 멤버십을 받아야 해서 계정에 영향을 줄 수 있습니다.

다른 문제가 있으면 「설정 › 정보와 업데이트 › 문제 신고」를 누르세요. 버전과 최근 오류가 자동으로 채워집니다. [Issue](https://github.com/yasneg616/maratone/issues)에 바로 올려도 됩니다. 오류 코드는 [목록](ERRORS.md)(중국어)에 있습니다.

## 개인정보

MARATONE은 자체 서버가 없습니다. 로그인은 각 서비스의 공식 웹사이트에서 하고, 로그인 상태와 재생목록, 재생 기록은 내 기기에만 저장됩니다. 사용 중인 서비스 외에는 새 버전을 확인하려고 GitHub에만 연결하며, 설정에서 끌 수 있습니다. Spotify와 Apple Music의 MV를 찾을 때는 곡 제목과 아티스트를 NetEase와 QQ Music에 보내며, 처음에는 먼저 물어봅니다.

## 소스에서 실행

```powershell
npm ci
npm start
```

Node.js 24가 필요합니다. 패키지 만들기, 테스트, 운영체제별 자세한 내용은 [사용 설명서](GUIDE.ko.md#개발-및-테스트)에 있습니다.

## 소개 영상

[![MARATONE — STAY · 52초 · 59.7 MiB](../design/stay.jpg)](https://github.com/yasneg616/maratone/releases/download/v0.2.0/MARATONE-STAY-White.mp4)

<sub>MARATONE — STAY · 52초 · 59.7 MiB</sub>

---

<sub>독립 프로젝트이며 어떤 음악 서비스와도 공식적인 관계가 없습니다. 이름과 로고는 각 회사의 것입니다. 재생할 수 있는 곡은 계정, 지역, 서비스의 규칙에 따라 다릅니다. 그림 속 곡과 아티스트는 지어낸 것입니다.</sub>
