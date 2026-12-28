import { tr } from './language'
import {
  Component,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { version } from '../package.json'
import { fault, useFaults, type Fault } from './faults'
import { Key } from './frame'
import { drawnBy } from './gl'
import { steps } from './steps'
import { hearing } from './pulse'
import { motionFacts } from './still'
import './report.css'

/* Something is wrong: one red band across a black window, where it is written
   down. It goes to the project's issues on GitHub. Nobody can write there without
   an account, and a key to it inside the program would be everybody's, so the
   browser opens GitHub's own form with everything filled in. */

type Bridge = {
  /** the system and its version; a phone says so itself */
  about?: () => Promise<string>
  /** false when there is no browser to show it */
  report?: (url: string) => Promise<boolean>
}
const bridge = () => window.media as unknown as Bridge
export const canReport = () => !!bridge().report

const HOME = 'https://github.com/yasneg616/maratone'
const FORM = HOME + '/issues/new?'
/** GitHub forgets a longer address on the way through its sign-in page. */
const LONGEST = 4000
const MOST = 300
const kinds = ['播放', '登录', '歌词', '界面', '其他']

async function facts() {
  const agent = navigator.userAgent
  const system =
    (await bridge()
      .about?.()
      .catch(() => '')) || /Android [\d.]+(; [^;)]+)?/.exec(agent)?.[0]
  const look = document.documentElement.classList.contains('ring-view')
  return [
    'MARATONE ' + version,
    `${system || window.media.os} / Chrome ${/Chrome\/(\d+)/.exec(agent)?.[1]}`,
    [
      localStorage.getItem('source') || 'cloud',
      look ? 'ring' : 'split',
      `${innerWidth}x${innerHeight}@${+devicePixelRatio.toFixed(2)}`,
      document.documentElement.lang,
      drawnBy() || 'no graphics card',
    ].join(' / '),
    motionFacts() + ' / ' + hearing(),
  ]
}
const line = ({ at, code, text, place }: Fault) =>
  [at, code, text, place && '@ ' + place].filter(Boolean).join(' ')
/** The very line of the program, as it was in this version. */
function source({ code, place }: Fault) {
  const [, file, row] = /^([\w./-]+\.\w+):(\d+)/.exec(place) || []
  return file ? `${code} → ${HOME}/blob/v${version}/${file}#L${row}` : ''
}
const whole = (text: string, info: string[], faults: Fault[], done: string[]) =>
  [
    text.trim(),
    faults.length && source(faults.at(-1)!),
    info.length &&
      ['```text', ...info, ...faults.map(line), ...done, '```'].join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
function address(
  title: string,
  text: string,
  info: string[],
  faults: Fault[],
  done: string[],
) {
  for (;;) {
    const body = whole(text, info, faults, done)
    const url = FORM + new URLSearchParams({ title, body })
    if (url.length <= LONGEST) return url
    // the oldest is left out first, and what was done before what went wrong
    if (done.length) done = done.slice(1)
    else if (faults.length) faults = faults.slice(1)
    else return url
  }
}

export const REPORT = 'maratone-report'
/** A message, and under it the code of what went wrong and where that was. With
    `report`, a press on the code opens the page. */
export function Said({ text, report }: { text: string; report?: boolean }) {
  const [words, code] = text.split('\n')
  const known = useFaults().filter((f) => f.code === code)
  if (!code) return tr(words)
  const place = known.at(-1)?.place.split(' < ')[0]
  const all = code + (place ? ' · ' + place : '')
  return (
    <>
      {tr(words)}
      {report && canReport() ? (
        <button
          type="button"
          className="said"
          title={tr('反馈问题')}
          onClick={() => window.dispatchEvent(new Event(REPORT))}
        >
          {all}
        </button>
      ) : (
        <small className="said">{all}</small>
      )}
    </>
  )
}

/** When the page cannot be drawn any more, this one stands in its place. */
export class Boundary extends Component<{ children: ReactNode }> {
  state = { down: false }
  static getDerivedStateFromError = () => ({ down: true })
  componentDidCatch(error: unknown) {
    fault('BLACKOUT', error, ' ')
  }
  render() {
    if (!this.state.down) return this.props.children
    return <Report down close={() => location.reload()} />
  }
}

/** What was typed stays, should the page be closed by accident. */
let draft = ''

export function Report({
  close,
  down,
}: {
  close: () => void
  /** nothing is left under this page: closing it starts the player again */
  down?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const [kind, setKind] = useState(down ? 3 : 0)
  const [text, setText] = useState(draft)
  const [info, setInfo] = useState<string[]>([])
  const [done] = useState(steps)
  const [along, setAlong] = useState(true)
  const first = down ? 'down' : 'ask'
  const [said, setSaid] = useState<keyof typeof words>(first)
  const faults = useFaults()
  const last = faults.at(-1)
  useEffect(() => {
    dialog.current!.showModal()
    // on a phone its keyboard would cover half of what there is to read
    if (window.media.os !== 'android') box.current!.focus()
    void facts().then(setInfo)
  }, [])
  const words = {
    ask: tr(
      '写下哪里不对、怎么重现。发送后浏览器会打开 GitHub，确认后才公开发布，需要 GitHub 账号。',
    ),
    down: tr(
      '画面出错，播放器停下来了。可以重新启动，也可以把这次的错误发给开发者。',
    ),
    sent: tr(
      '已在浏览器里打开。检查一遍，可以再贴上截图，然后按绿色按钮发布。',
    ),
    copied: tr('已复制。没有 GitHub 账号的话，可以贴到别处发给开发者。'),
    failed: tr('没能打开浏览器。请复制内容，自己贴到 GitHub。'),
    stuck: tr('没能复制，请手动选取文字。'),
  }
  const sending = [
    along ? info : [],
    along ? faults : [],
    along ? done : [],
  ] as const
  // a crash says enough by itself
  const empty = !text.trim() && !down
  const title = () => {
    const first = [...(text.trim() || last?.code || '').split('\n')[0]]
    return (
      `[${tr(kinds[kind])}] ` +
      first.slice(0, 40).join('') +
      (first.length > 40 ? '…' : '')
    )
  }
  async function send(e: FormEvent) {
    e.preventDefault()
    const done = await bridge().report!(
      address(title(), text, ...sending),
    ).catch(() => false)
    setSaid(done ? 'sent' : 'failed')
  }
  const copy = () =>
    navigator.clipboard
      .writeText(title() + '\n\n' + whole(text, ...sending))
      .then(
        () => setSaid('copied'),
        () => setSaid('stuck'),
      )
  return (
    <dialog
      ref={dialog}
      className="fault"
      aria-label={tr('反馈问题')}
      onClose={close}
      onCancel={(e) => down && e.preventDefault()}
    >
      <form className="fault-band" onSubmit={(e) => void send(e)}>
        <i className="fault-cut" aria-hidden="true" />
        <i className="fault-cut b" aria-hidden="true" />
        <h2>
          <svg viewBox="0 0 24 22" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M12 0 24 22H0ZM12 4.4 3.6 19.8H20.4ZM10.9 9.6H13.1V15H10.9ZM10.9 16.4H13.1V18.4H10.9Z"
            />
          </svg>
          <span data-t="ERROR" aria-hidden="true" />
          <small>{tr('反馈问题')}</small>
        </h2>
        <p role="status">{words[said]}</p>
        {last && (
          <div className="fault-code">
            <b>{last.code}</b>
            <span>{last.place.split(' < ')[0] || last.text}</span>
          </div>
        )}
        <div className="fault-kinds" role="radiogroup" aria-label={tr('类型')}>
          {kinds.map((name, i) => (
            <label key={name}>
              <input
                type="radio"
                name="kind"
                checked={kind === i}
                onChange={() => setKind(i)}
              />
              {tr(name)}
            </label>
          ))}
        </div>
        <div className="fault-text">
          <textarea
            ref={box}
            required={!down}
            maxLength={MOST}
            aria-label={tr('哪里不对')}
            placeholder={tr('例如：点了登录没有反应')}
            value={text}
            onChange={(e) => {
              draft = e.target.value
              setText(draft)
              setSaid(first)
            }}
          />
          <span aria-hidden="true" data-t={text.length + ' / ' + MOST} />
        </div>
        <div className="fault-keys">
          {down && (
            <button type="button" className="main" onClick={close}>
              <i aria-hidden="true" />
              {tr('重新启动')}
            </button>
          )}
          {canReport() && (
            <button
              type="submit"
              className={down ? undefined : 'main'}
              disabled={empty}
            >
              {!down && <i aria-hidden="true" />}
              {tr('发送到 GitHub')}
            </button>
          )}
          <button type="button" disabled={empty} onClick={() => void copy()}>
            {tr('复制内容')}
          </button>
          {!down && (
            <button type="button" onClick={() => dialog.current!.close()}>
              {tr('关闭')}
              <Key>ESC</Key>
            </button>
          )}
        </div>
      </form>
      <div className="fault-log">
        <p>{tr('下面的信息有助于我快速定位问题，截图时请截完全。')}</p>
        <button
          type="button"
          role="switch"
          aria-checked={along}
          aria-label={tr('附上这些信息')}
          onClick={() => setAlong(!along)}
        >
          {tr('附上这些信息')}
          <i aria-hidden="true">{along ? 'ON' : 'OFF'}</i>
        </button>
        <pre data-off={along ? undefined : ''}>
          {[...info, ...faults.map(line), ...done].join('\n')}
        </pre>
      </div>
    </dialog>
  )
}
