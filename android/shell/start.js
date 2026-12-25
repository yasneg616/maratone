// Runs before everything else, and in any web view that was ever made, so it is written
// the old way. The player is drawn by the phone's own web view: where that is too old,
// or something breaks before there is a page, this says so. It would only be black.
;(function () {
  var OLDEST = 88
  var version =
    Number((/Chrome\/(\d+)/.exec(navigator.userAgent) || [])[1]) || 0
  var tongue = (navigator.language || '').toLowerCase()
  var first = ''
  var texts = {
    zh: [
      '手机的网页组件太旧',
      'MARATONE 打不开',
      'MARATONE 需要 88 或更新的版本，这台手机上是 %。',
      '请在手机的应用商店搜索「Android System WebView」并更新，再重新打开 MARATONE。找不到时，更新系统或 Chrome 浏览器也可以。',
      '请把这一页截图发给作者。网页组件版本：',
    ],
    tw: [
      '手機的網頁元件太舊',
      'MARATONE 打不開',
      'MARATONE 需要 88 或更新的版本，這台手機上是 %。',
      '請在手機的應用程式商店搜尋「Android System WebView」並更新，再重新開啟 MARATONE。找不到時，更新系統或 Chrome 瀏覽器也可以。',
      '請把這一頁截圖傳給作者。網頁元件版本：',
    ],
    ja: [
      'WebView が古すぎます',
      'MARATONE を開けません',
      'MARATONE にはバージョン 88 以降が必要です。この端末のバージョンは % です。',
      'アプリストアで「Android System WebView」を更新し、MARATONE を開き直してください。見つからない場合は、システムまたは Chrome を更新してください。',
      'この画面のスクリーンショットを作者に送ってください。WebView のバージョン：',
    ],
    ko: [
      'WebView가 너무 오래되었습니다',
      'MARATONE을 열 수 없습니다',
      'MARATONE에는 버전 88 이상이 필요합니다. 이 기기의 버전은 %입니다.',
      '앱 스토어에서 "Android System WebView"를 업데이트한 뒤 MARATONE을 다시 여세요. 찾을 수 없으면 시스템이나 Chrome을 업데이트하세요.',
      '이 화면을 캡처해 제작자에게 보내 주세요. WebView 버전: ',
    ],
    en: [
      'The web view of this phone is too old',
      'MARATONE could not start',
      'MARATONE needs version 88 or later. This phone has %.',
      'Update "Android System WebView" in the app store of the phone, then open MARATONE again. If it is not there, update the system or Chrome.',
      'Please send a screenshot of this page to the author. Version of the web view: ',
    ],
  }
  var words =
    texts[
      /^zh/.test(tongue)
        ? /hant|tw|hk|mo/.test(tongue)
          ? 'tw'
          : 'zh'
        : tongue.slice(0, 2)
    ] || texts.en
  function line(tag, text, style) {
    var el = document.createElement(tag)
    el.appendChild(document.createTextNode(text))
    el.style.cssText = 'margin:0 0 16px;' + style
    return el
  }
  function say() {
    var box = document.createElement('div')
    box.id = 'unopened'
    box.style.cssText =
      'position:fixed;top:0;right:0;bottom:0;left:0;z-index:99;overflow:auto;padding:72px 24px 24px;background:#cbf04f;color:#151517;font:16px/1.6 sans-serif'
    box.appendChild(
      line(
        'h1',
        words[window.outdated ? 0 : 1],
        'font-size:28px;line-height:1.25',
      ),
    )
    if (window.outdated) {
      box.appendChild(line('p', words[2].replace('%', version), ''))
      box.appendChild(line('p', words[3], ''))
    } else {
      box.appendChild(line('p', words[4] + version, ''))
      box.appendChild(
        line('p', first, 'font:12px/1.5 monospace;word-wrap:break-word'),
      )
    }
    document.body.appendChild(box)
    return box
  }
  window.addEventListener('error', function (e) {
    first =
      first ||
      (e.message
        ? e.message + ' ' + (e.filename || '').split('/').pop() + ':' + e.lineno
        : '')
  })
  if (version && version < OLDEST) {
    window.outdated = true
    document.addEventListener('DOMContentLoaded', say)
    return
  }
  window.addEventListener('load', function () {
    var page = document.getElementById('root')
    var box
    // a page that comes after all takes its place back
    setInterval(function () {
      if (page.childElementCount) {
        if (box) document.body.removeChild(box)
        box = undefined
      } else if (!box) box = say()
    }, 4000)
  })
})()
