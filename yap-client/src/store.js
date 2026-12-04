//data appky, vacsina sa nacitava zo servera

import { reactive } from 'vue'
import { api, getToken, setToken } from 'src/api'
import { connectSocket, disconnectSocket, onEvent } from 'src/socket'

//mock data

//users, kanaly a clenovia sa nacitavaju zo servera
const users = []
const channels = []
const members = []

//kto prave pise, chodi cez websocket
const typing = []

//spravy co pridu po kliknuti na test notifikacie
const incoming = [
  { channel: 1, user: 2, text: '@jozko máš hotový ten príkazový riadok?' },
  { channel: 2, user: 3, text: 'zajtra konzultácia o 10:00' },
  { channel: 1, user: 4, text: 'kto ide na obed?' },
  { channel: 1, user: 6, text: 'vyskúšajte notifikácie' }
]

//spravy sa nacitavaju zo servera, pozri loadMessages
const messages = []

//stav

export const store = reactive({
  users,
  channels,
  members,
  messages,
  typing,
  incoming,
  me: null,
  currentChannel: null,
  lastIncoming: null, //posledna sprava co prisla cez websocket (kvoli notifikaciam)
  refresh: 0, //ked sa zvysi, layout nacita spravy znova (napr. po prepnuti z offline)
  onlyMe: false, //notifikacie iba ked ma niekto oznaci
  offlineSince: 0 //kedy sa dal offline, 0 = nie je offline
})

let lastId = 1000
function newId () {
  lastId++
  return lastId
}

//helpery

export function getUser (id) {
  return store.users.find(user => user.id === id)
}

export function getUserByNick (nick) {
  return store.users.find(user => user.nick.toLowerCase() === nick.toLowerCase())
}

export function getChannel (id) {
  return store.channels.find(channel => channel.id === id)
}

export function getMember (channelId, userId) {
  return store.members.find(member => member.channel === channelId && member.user === userId)
}

export function isInvited (channelId) {
  const member = getMember(channelId, store.me.id)
  return member !== undefined && member.state === 'invited'
}

//kanaly kde som clen alebo pozvany, pozvanky idu hore
export function myChannels () {
  const result = store.channels.filter(channel => {
    const member = getMember(channel.id, store.me.id)
    return member !== undefined && member.state !== 'banned'
  })
  return result.sort((a, b) => isInvited(b.id) - isInvited(a.id))
}

export function channelMembers (channelId) {
  return store.members.filter(member => member.channel === channelId && member.state !== 'banned')
}

//ked som offline, nove spravy od inych neukazujem
export function channelMessages (channelId) {
  return store.messages.filter(message =>
    message.channel === channelId &&
    (!store.offlineSince || message.time < store.offlineSince || message.user === store.me.id)
  )
}

export function channelTyping (channelId) {
  return store.typing.filter(t => t.channel === channelId && t.user !== store.me?.id)
}

export function isMentioned (message) {
  if (!store.me || !store.me.nick || !message.text) return false
  const escaped = store.me.nick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(^|\\s)@' + escaped + '(?=$|\\s|[.,!?;:])', 'i').test(message.text)
}

//login, register, stav, spravy

//user zo servera, ak ho mame aj v mock datach tak sa spoja
function setMe (user, token, isRestore = false) {
  setToken(token)
  var existing = getUser(user.id)
  if (existing) {
    Object.assign(existing, user)
    store.me = existing
  } else {
    store.users.push(user)
    store.me = user
  }

  var savedOffline = isRestore ? Number(sessionStorage.getItem('offlineSince') || 0) : 0
  store.onlyMe = !!user.notifyOnlyMentions
  store.currentChannel = null
  connectSocket(token, store.me.id)

  //ak si user rucne nastavil offline alebo dnd, po refreshi mu stav neprepiseme
  if (isRestore && savedOffline && user.status === 'offline') {
    store.me.status = 'offline'
    store.offlineSince = savedOffline
  } else if (user.status === 'dnd') {
    store.me.status = 'dnd'
    store.offlineSince = 0
    sessionStorage.removeItem('offlineSince')
  } else {
    store.me.status = 'online'
    store.offlineSince = 0
    sessionStorage.removeItem('offlineSince')
    api('PUT', '/account/status', { status: 'online' }).catch(() => {})
  }
}

export async function login (email, password) {
  try {
    var result = await api('POST', '/auth/login', { email: email, password: password })
    setMe(result.data.user, result.data.token)
    await loadChannels()
    return null
  } catch (error) {
    return error.message
  }
}

export async function register (firstName, lastName, nick, email, password) {
  if (!firstName || !lastName || !nick || !email || !password) return 'Vyplňte všetky polia'
  try {
    var result = await api('POST', '/auth/signup', {
      fullName: firstName + ' ' + lastName,
      firstName: firstName,
      lastName: lastName,
      nick: nick,
      email: email,
      password: password,
      passwordConfirmation: password
    })
    setMe(result.data.user, result.data.token)
    await loadChannels()
    return null
  } catch (error) {
    return error.message
  }
}

//po refreshi stranky, ak mame token tak sa skusime prihlasit
export async function restoreSession () {
  var token = getToken()
  if (!token) return
  try {
    var result = await api('GET', '/account/profile')
    setMe(result.data, token, true)
    await loadChannels()
  } catch (error) {
    setToken(null)
  }
}

export async function logout () {
  try {
    await api('PUT', '/account/status', { status: 'offline' })
    await api('POST', '/account/logout')
  } catch (error) {
  }
  sessionStorage.removeItem('offlineSince')
  disconnectSocket()
  setToken(null)
  store.me = null
  store.currentChannel = null
  store.offlineSince = 0
}

//websocket - nova sprava od niekoho ineho
onEvent('message:new', (data) => {
  if (!store.me) return
  //kto poslal spravu uz nepise
  removeTyping(data.channelId, data.userId)
  var message = addMessage(data)
  if (!message) return
  var channel = getChannel(message.channel)
  if (channel) channel.lastMessage = message.time
  store.lastIncoming = message
})

//websocket - niekto pise (prazdny text = prestal)
onEvent('typing', (data) => {
  if (!store.me) return
  if (!data.text) {
    removeTyping(data.channelId, data.userId)
    return
  }
  if (!getUser(data.userId)) {
    store.users.push({ id: data.userId, nick: data.nick, status: 'online' })
  }
  var entry = store.typing.find(t => t.channel === data.channelId && t.user === data.userId)
  if (entry) {
    entry.text = data.text
    entry.time = Date.now()
  } else {
    store.typing.push({ channel: data.channelId, user: data.userId, text: data.text, time: Date.now() })
  }
})

function removeTyping (channelId, userId) {
  store.typing = store.typing.filter(t => !(t.channel === channelId && t.user === userId))
}

//ked niekto 10s nic nenapisal, zmizne z "pise..."
setInterval(() => {
  var old = Date.now() - 10000
  if (store.typing.some(t => t.time < old)) {
    store.typing = store.typing.filter(t => t.time >= old)
  }
}, 2000)

//moje pisanie posielame na server, najviac raz za 300ms
var typingTimer = null
var typingSentAt = 0
var typingPending = null
var typingLast = null

export function sendTyping (channelId, text) {
  if (!channelId || !store.me || store.me.status === 'offline') return
  //prikazy nikomu neukazujeme
  if (text.startsWith('/')) text = ''
  if (typingLast && typingLast.channel === channelId && typingLast.text === text && !typingPending) return

  typingPending = { channel: channelId, text: text }
  if (typingTimer) return
  var wait = Math.max(0, 300 - (Date.now() - typingSentAt))
  typingTimer = setTimeout(flushTyping, wait)
}

function flushTyping () {
  typingTimer = null
  if (!typingPending) return
  var item = typingPending
  typingPending = null
  typingSentAt = Date.now()
  typingLast = item
  api('POST', '/channels/' + item.channel + '/typing', { text: item.text }).catch(() => {})
}

//pri prepnuti kanala, aby som v starom kanali "neostal pisat"
export function stopTyping (channelId) {
  if (!channelId || !typingLast || typingLast.channel !== channelId || !typingLast.text) return
  clearTimeout(typingTimer)
  typingTimer = null
  typingPending = null
  typingLast = { channel: channelId, text: '' }
  api('POST', '/channels/' + channelId + '/typing', { text: '' }).catch(() => {})
}

//websocket - po vypadku spojenia nacitame vsetko znova, mohli sme nieco zmeskat
onEvent('reconnect', async () => {
  if (!store.me) return
  await loadChannels()
  if (store.currentChannel) await loadMembers(store.currentChannel)
  store.refresh++
})

//nastavenie notifikacii sa ulozi na server
export async function saveOnlyMe (value) {
  store.onlyMe = value
  try {
    await api('PUT', '/account/notifications', { onlyMentions: value })
    return null
  } catch (error) {
    return error.message
  }
}

//websocket - niekto zmenil stav
onEvent('status:changed', (data) => {
  var user = getUser(data.userId)
  if (user) user.status = data.status
})

//websocket - zmena kanalov (pozvanka, kick, zrusenie kanala...)
onEvent('channels:changed', async () => {
  if (!store.me) return
  await loadChannels()
  if (store.currentChannel) await loadMembers(store.currentChannel)
})

//stav sa ulozi na server a ostatni ho hned uvidia
export async function setStatus (status) {
  if (!store.me) return null
  var wasOffline = store.me.status === 'offline'
  try {
    await api('PUT', '/account/status', { status: status })
  } catch (error) {
    return error.message
  }

  store.me.status = status
  if (status === 'offline') {
    var since = Date.now()
    store.offlineSince = since
    sessionStorage.setItem('offlineSince', String(since))
  } else {
    store.offlineSince = 0
    sessionStorage.removeItem('offlineSince')
  }

  //po prepnuti z offline sa kanaly a spravy nacitaju znova
  if (wasOffline && status !== 'offline') {
    await loadChannels()
    if (store.currentChannel) await loadMembers(store.currentChannel)
    store.refresh++
  }
  return null
}

//nacita 1 stranu sprav kanala zo servera (20 sprav, od najnovsich)
export async function loadMessages (channelId, page) {
  var result
  try {
    result = await api('GET', '/channels/' + channelId + '/messages?page=' + page)
  } catch (error) {
    return { hasMore: false, error: error.message }
  }

  //pri 1. strane zahodime stare spravy kanala
  if (page === 1) {
    store.messages = store.messages.filter(message => message.channel !== channelId)
  }

  for (var item of result.data) {
    addMessage(item)
  }

  return { hasMore: result.metadata.currentPage < result.metadata.lastPage }
}

//prida spravu zo servera do store (ak tam este nie je)
export function addMessage (item) {
  if (!getUser(item.userId)) {
    store.users.push({ id: item.userId, nick: item.nick, status: 'offline' })
  }
  if (store.messages.some(message => message.id === item.id)) return null

  var message = {
    id: item.id,
    channel: item.channelId,
    user: item.userId,
    time: new Date(item.createdAt).getTime(),
    text: item.text
  }
  store.messages.push(message)
  store.messages.sort((a, b) => a.time - b.time)
  return message
}

export async function sendMessage (text) {
  if (store.me.status === 'offline') {
    return 'Ste v stave offline. Pre odosielanie správ zmeňte svoj stav na online.'
  }
  const channel = getChannel(store.currentChannel)
  if (!channel || isInvited(channel.id)) return 'Nie ste členom tohto kanála'

  try {
    var result = await api('POST', '/channels/' + channel.id + '/messages', { text: text })
    addMessage(result.data)
  } catch (error) {
    return error.message
  }
  channel.lastMessage = Date.now()
  return null
}

//moje kanaly zo servera
export async function loadChannels () {
  var result = await api('GET', '/channels')

  store.channels = result.data.map(item => ({
    id: item.id,
    name: item.name,
    type: item.type,
    admin: item.adminId,
    lastMessage: new Date(item.lastMessageAt).getTime()
  }))

  //moje clenstva prepiseme tymi zo servera
  store.members = store.members.filter(member => member.user !== store.me.id)
  for (var item of result.data) {
    store.members.push({ channel: item.id, user: store.me.id, state: item.state })
  }

  //ked uz nie som v otvorenom kanali
  if (store.currentChannel && !getChannel(store.currentChannel)) {
    store.currentChannel = null
  }
}

//clenovia kanala zo servera
export async function loadMembers (channelId) {
  var result
  try {
    result = await api('GET', '/channels/' + channelId + '/members')
  } catch (error) {
    return
  }

  store.members = store.members.filter(member => member.channel !== channelId || member.user === store.me.id)
  for (var item of result.data) {
    var user = getUser(item.userId)
    var data = { id: item.userId, nick: item.nick, firstName: item.firstName, lastName: item.lastName, status: item.status }
    if (user && user.id === store.me.id) delete data.status
    if (user) Object.assign(user, data)
    else store.users.push(data)
    if (item.userId !== store.me.id) {
      store.members.push({ channel: channelId, user: item.userId, state: item.state })
    }
  }
}

export async function acceptInvite (channelId) {
  try {
    await api('POST', '/channels/' + channelId + '/accept')
  } catch (error) {
    return error.message
  }
  await loadChannels()
  await loadMembers(channelId)
  return null
}

export async function declineInvite (channelId) {
  try {
    await api('POST', '/channels/' + channelId + '/decline')
  } catch (error) {
    return error.message
  }
  if (store.currentChannel === channelId) store.currentChannel = null
  await loadChannels()
  return null
}

//kanaly a prikazy

//novy kanal cez tlacidlo
export async function createChannel (name, isPrivate = false) {
  name = name.trim().toLowerCase()
  if (!name) return 'Zadajte názov kanála'
  try {
    var result = await api('POST', '/channels/join', { name: name, private: isPrivate, create: true })
    await loadChannels()
    store.currentChannel = result.channelId
    return null
  } catch (error) {
    return error.message
  }
}

//zrusenie kanala (iba spravca)
export async function deleteChannel (channelId) {
  var result = await api('DELETE', '/channels/' + channelId)
  if (store.currentChannel === channelId) store.currentChannel = null
  await loadChannels()
  return result.message
}

//opustenie kanala, ked som spravca tak kanal zanikne
export async function leaveChannel (channelId) {
  var result = await api('POST', '/channels/' + channelId + '/leave')
  if (store.currentChannel === channelId) store.currentChannel = null
  await loadChannels()
  return result.message
}

//fake sprava zo servera na test notifikacii
export function triggerIncomingMessage () {
  var next = store.incoming.shift()

  //ked dojdu spravy z incoming, posle sa tato
  if (!next) {
    var channelId = store.currentChannel
    if (!channelId) channelId = 1
    next = { channel: channelId, user: 2, text: '@' + store.me.nick + ' nová správa na otestovanie notifikácií!' }
  }

  var now = Date.now()
  var msg = { id: newId(), channel: next.channel, user: next.user, time: now, text: next.text }
  store.messages.push(msg)

  var channel = getChannel(next.channel)
  if (channel) channel.lastMessage = now

  return msg
}

//prikazy z prikazoveho riadku
export async function executeCommand (rawText) {
  const parts = rawText.trim().split(/\s+/)
  const cmd = parts[0].toLowerCase()
  const arg1 = parts[1]
  const arg2 = parts[2]
  const channel = getChannel(store.currentChannel)
  const isAdmin = channel && channel.admin === store.me.id

  if (cmd === '/join') {
    if (!arg1) return { ok: false, message: 'Použitie: /join channelName [private]' }
    try {
      var result = await api('POST', '/channels/join', { name: arg1, private: arg2 === 'private' })
      await loadChannels()
      store.currentChannel = result.channelId
      return { ok: true, message: result.message }
    } catch (error) {
      return { ok: false, message: error.message }
    }
  }

  if (!channel) return { ok: false, message: 'Nie ste v žiadnom kanáli.' }
  if (isInvited(channel.id)) return { ok: false, message: 'V tomto kanáli ste zatiaľ iba pozvaný. Najprv prijmite pozvánku.' }

  if (cmd === '/invite' || cmd === '/revoke' || cmd === '/kick') {
    if (!arg1) return { ok: false, message: 'Použitie: ' + cmd + ' nickName' }
    try {
      var result = await api('POST', '/channels/' + channel.id + '/' + cmd.substring(1), { nick: arg1 })
      await loadMembers(channel.id)
      return { ok: true, message: result.message }
    } catch (error) {
      return { ok: false, message: error.message }
    }
  }

  if (cmd === '/list') {
    await loadMembers(channel.id)
    const list = channelMembers(channel.id)
    const formatted = list.map(m => {
      const u = getUser(m.user)
      const role = m.user === channel.admin ? ' [správca]' : (m.state === 'invited' ? ' [pozvaný]' : '')
      return `@${u ? u.nick : m.user}${role}`
    }).join(', ')
    return { ok: true, message: `Členovia (#${channel.name}): ${formatted}` }
  }

  if (cmd === '/cancel') {
    try {
      return { ok: true, message: await leaveChannel(channel.id) }
    } catch (error) {
      return { ok: false, message: error.message }
    }
  }

  if (cmd === '/quit') {
    if (!isAdmin) return { ok: false, message: 'Iba správca môže zrušiť kanál príkazom /quit.' }
    try {
      return { ok: true, message: await deleteChannel(channel.id) }
    } catch (error) {
      return { ok: false, message: error.message }
    }
  }

  return { ok: false, message: `Neznámy príkaz: ${cmd}` }
}
