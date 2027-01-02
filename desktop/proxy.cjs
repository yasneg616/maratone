// The page is not the first thing to use the network, and its requests do not all
// go through one session. The proxy is therefore kept here, applied before the
// window opens, and shared by every part of the desktop program.
const { app, session } = require('electron')
const fs = require('node:fs')
const net = require('node:net')
const path = require('node:path')
const { domainToASCII } = require('node:url')

const modes = ['direct', 'system', 'manual']
const protocols = ['http', 'https', 'socks5']
const initial = { mode: 'system', protocol: 'http', host: '', port: '' }
const partitions = [
  'persist:netease-web',
  'persist:qq-music',
  'persist:kugou-music',
  'twin',
  'update',
]
const file = () => path.join(app.getPath('userData'), 'proxy.json')
let state = { ...initial }
let queue = Promise.resolve()
const watchers = new Set()

/** A host name, IPv4 address or IPv6 address, without brackets. */
function hostname(value) {
  if (typeof value !== 'string') return ''
  let host = value.trim()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (net.isIP(host)) return host.toLowerCase()
  host = domainToASCII(host).toLowerCase()
  if (
    !host ||
    host.length > 253 ||
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
      host,
    )
  )
    return ''
  return host
}

function portNumber(value) {
  const text =
    typeof value === 'number' && Number.isInteger(value)
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : ''
  if (!/^\d{1,5}$/.test(text)) return 0
  const port = Number(text)
  return port >= 1 && port <= 65535 ? port : 0
}

function normalize(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid proxy settings')
  const { mode } = value
  const protocol = protocols.includes(value.protocol) ? value.protocol : 'http'
  const host = hostname(value.host)
  const port = portNumber(value.port)
  if (
    !modes.includes(mode) ||
    (value.protocol !== undefined && !protocols.includes(value.protocol))
  )
    throw Error('Invalid proxy settings')
  if (mode === 'manual' && (!host || !port)) throw Error('Invalid proxy settings')
  return { mode, protocol, host, port: port ? String(port) : '' }
}

function address(host) {
  return net.isIPv6(host) ? `[${host}]` : host
}

function rule(config) {
  return `${config.protocol}://${address(config.host)}:${config.port}`
}

function chromium(config) {
  if (config.mode === 'manual')
    return {
      mode: 'fixed_servers',
      proxyRules: rule(config),
      proxyBypassRules: '<-loopback>',
    }
  return { mode: config.mode }
}

/** Every session that sends a request for the player. */
function sessions() {
  return [
    session.defaultSession,
    ...partitions.map((name) => session.fromPartition(name)),
  ]
}

async function configure(config) {
  const choices = chromium(config)
  await Promise.all(
    sessions().map(async (store) => {
      await store.setProxy(choices)
      // Pooled sockets would otherwise keep using the previous proxy.
      await store.closeAllConnections()
    }),
  )
}

function remember(config) {
  const name = file()
  fs.mkdirSync(path.dirname(name), { recursive: true })
  fs.writeFileSync(name + '.new', JSON.stringify(config))
  fs.renameSync(name + '.new', name)
}

function current() {
  return { ...state }
}

function load() {
  try {
    return normalize(JSON.parse(fs.readFileSync(file(), 'utf8')))
  } catch {
    return { ...initial }
  }
}

/** Applied once, before the main window or any partition is opened. */
function start() {
  return (async () => {
    const saved = load()
    try {
      await configure(saved)
      state = saved
    } catch {
      state = { ...initial }
      await configure(state).catch(() => {})
    }
  })()
}

/** Changes are one at a time: the last choice is also the one on disk. */
function change(value) {
  const job = queue.then(async () => {
    const next = normalize(value)
    const before = state
    try {
      await configure(next)
    } catch (error) {
      await configure(before).catch(() => {})
      throw error
    }
    try {
      remember(next)
    } catch (error) {
      await configure(before).catch(() => {})
      throw error
    }
    state = next
    for (const look of watchers) await Promise.resolve(look(current())).catch(() => {})
    return current()
  })
  queue = job.catch(() => {})
  return job
}

function watch(listener) {
  watchers.add(listener)
  return () => watchers.delete(listener)
}

/** The extra command line that WebView2 needs, if any. */
function webArguments() {
  if (state.mode === 'direct') return '--no-proxy-server'
  if (state.mode === 'manual')
    return `--proxy-server=${rule(state)} --proxy-bypass-list=<-loopback>`
  return ''
}

module.exports = { start, current, change, watch, webArguments }
