import { defineStore, acceptHMRUpdate } from 'pinia'
import { api } from 'src/api'
import { useAuthStore } from 'src/stores/auth'

let lastMockId = 1000
function newMockId () {
  lastMockId++
  return lastMockId
}

let typingTimer = null
let typingSentAt = 0
let typingPending = null
let typingLast = null

function flushTyping () {
  typingTimer = null
  if (!typingPending) return
  const item = typingPending
  typingPending = null
  typingSentAt = Date.now()
  typingLast = item
  api('POST', '/channels/' + item.channel + '/typing', { text: item.text }).catch(() => {})
}

export const useChannelsStore = defineStore('channels', {
  state: () => ({
    users: [],
    channels: [],
    members: [],
    messages: [],
    typing: [],
    incoming: [
      { channel: 1, user: 2, text: '@jozko máš hotový ten príkazový riadok?' },
      { channel: 2, user: 3, text: 'zajtra konzultácia o 10:00' },
      { channel: 1, user: 4, text: 'kto ide na obed?' },
      { channel: 1, user: 6, text: 'vyskúšajte notifikácie' }
    ],
    currentChannel: null,
    lastIncoming: null,
    refresh: 0
  }),

  getters: {
    myChannels (state) {
      const auth = useAuthStore()
      if (!auth.me) return []
      const result = state.channels.filter((channel) => {
        const member = state.members.find((m) => m.channel === channel.id && m.user === auth.me.id)
        return member !== undefined && member.state !== 'banned'
      })
      return result.sort((a, b) => {
        const aInv = state.members.some((m) => m.channel === a.id && m.user === auth.me.id && m.state === 'invited')
        const bInv = state.members.some((m) => m.channel === b.id && m.user === auth.me.id && m.state === 'invited')
        return Number(bInv) - Number(aInv)
      })
    },

    activeChannel () {
      return this.myChannels.find((channel) => channel.id === this.currentChannel) || null
    }
  },

  actions: {
    upsertUser (user) {
      const existing = this.getUser(user.id)
      if (existing) {
        Object.assign(existing, user)
      } else {
        this.users.push({ ...user })
      }
    },

    updateUserStatus (userId, status) {
      const user = this.getUser(userId)
      if (user) user.status = status
    },

    resetOnLogout () {
      this.currentChannel = null
      this.typing = []
      clearTimeout(typingTimer)
      typingTimer = null
      typingPending = null
      typingLast = null
    },

    getUser (id) {
      return this.users.find((user) => user.id === id)
    },

    getUserByNick (nick) {
      return this.users.find((user) => user.nick && user.nick.toLowerCase() === nick.toLowerCase())
    },

    getChannel (id) {
      return this.channels.find((channel) => channel.id === id)
    },

    getMember (channelId, userId) {
      return this.members.find((member) => member.channel === channelId && member.user === userId)
    },

    isInvited (channelId) {
      const auth = useAuthStore()
      if (!auth.me) return false
      const member = this.getMember(channelId, auth.me.id)
      return member !== undefined && member.state === 'invited'
    },

    channelMembers (channelId) {
      return this.members.filter((member) => member.channel === channelId && member.state !== 'banned')
    },

    channelMessages (channelId) {
      const auth = useAuthStore()
      if (!auth.me) return []
      return this.messages.filter((message) =>
        message.channel === channelId &&
        (!auth.offlineSince || message.time < auth.offlineSince || message.user === auth.me.id)
      )
    },

    channelTyping (channelId) {
      const auth = useAuthStore()
      return this.typing.filter((t) => t.channel === channelId && t.user !== auth.me?.id)
    },

    isMentioned (message) {
      const auth = useAuthStore()
      if (!auth.me || !auth.me.nick || !message.text) return false
      const escaped = auth.me.nick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp('(^|\\s)@' + escaped + '(?=$|\\s|[.,!?;:])', 'i').test(message.text)
    },

    removeTyping (channelId, userId) {
      this.typing = this.typing.filter((t) => !(t.channel === channelId && t.user === userId))
    },

    cleanupStaleTyping () {
      const old = Date.now() - 10000
      if (this.typing.some((t) => t.time < old)) {
        this.typing = this.typing.filter((t) => t.time >= old)
      }
    },

    handleIncomingMessage (data) {
      const auth = useAuthStore()
      if (!auth.me) return
      this.removeTyping(data.channelId, data.userId)
      const message = this.addMessage(data)
      if (!message) return
      const channel = this.getChannel(message.channel)
      if (channel) channel.lastMessage = message.time
      this.lastIncoming = message
    },

    handleTypingEvent (data) {
      const auth = useAuthStore()
      if (!auth.me) return
      if (!data.text) {
        this.removeTyping(data.channelId, data.userId)
        return
      }
      if (!this.getUser(data.userId)) {
        this.users.push({ id: data.userId, nick: data.nick, status: 'online' })
      }
      const entry = this.typing.find((t) => t.channel === data.channelId && t.user === data.userId)
      if (entry) {
        entry.text = data.text
        entry.time = Date.now()
      } else {
        this.typing.push({ channel: data.channelId, user: data.userId, text: data.text, time: Date.now() })
      }
    },

    async handleReconnect () {
      const auth = useAuthStore()
      if (!auth.me) return
      await this.loadChannels()
      if (this.currentChannel) await this.loadMembers(this.currentChannel)
      this.refresh++
    },

    sendTyping (channelId, text) {
      const auth = useAuthStore()
      if (!channelId || !auth.me || auth.me.status === 'offline') return
      if (text.startsWith('/')) text = ''
      if (typingLast && typingLast.channel === channelId && typingLast.text === text && !typingPending) return

      typingPending = { channel: channelId, text }
      if (typingTimer) return
      const wait = Math.max(0, 300 - (Date.now() - typingSentAt))
      typingTimer = setTimeout(flushTyping, wait)
    },

    stopTyping (channelId) {
      if (!channelId || !typingLast || typingLast.channel !== channelId || !typingLast.text) return
      clearTimeout(typingTimer)
      typingTimer = null
      typingPending = null
      typingLast = { channel: channelId, text: '' }
      api('POST', '/channels/' + channelId + '/typing', { text: '' }).catch(() => {})
    },

    async loadMessages (channelId, page) {
      let result
      try {
        result = await api('GET', '/channels/' + channelId + '/messages?page=' + page)
      } catch (error) {
        return { hasMore: false, error: error.message }
      }

      if (page === 1) {
        this.messages = this.messages.filter((message) => message.channel !== channelId)
      }

      for (const item of result.data) {
        this.addMessage(item)
      }

      return { hasMore: result.metadata.currentPage < result.metadata.lastPage }
    },

    addMessage (item) {
      if (!this.getUser(item.userId)) {
        this.users.push({ id: item.userId, nick: item.nick, status: 'offline' })
      }
      if (this.messages.some((message) => message.id === item.id)) return null

      const message = {
        id: item.id,
        channel: item.channelId,
        user: item.userId,
        time: new Date(item.createdAt).getTime(),
        text: item.text
      }
      this.messages.push(message)
      this.messages.sort((a, b) => a.time - b.time)
      return message
    },

    async sendMessage (text) {
      const auth = useAuthStore()
      if (auth.me.status === 'offline') {
        return 'Ste v stave offline. Pre odosielanie správ zmeňte svoj stav na online.'
      }
      const channel = this.getChannel(this.currentChannel)
      if (!channel || this.isInvited(channel.id)) return 'Nie ste členom tohto kanála'

      try {
        const result = await api('POST', '/channels/' + channel.id + '/messages', { text })
        this.addMessage(result.data)
      } catch (error) {
        return error.message
      }
      channel.lastMessage = Date.now()
      return null
    },

    async loadChannels () {
      const auth = useAuthStore()
      if (!auth.me) return
      const result = await api('GET', '/channels')

      this.channels = result.data.map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        admin: item.adminId,
        lastMessage: new Date(item.lastMessageAt).getTime()
      }))

      this.members = this.members.filter((member) => member.user !== auth.me.id)
      for (const item of result.data) {
        this.members.push({ channel: item.id, user: auth.me.id, state: item.state })
      }

      if (this.currentChannel && !this.getChannel(this.currentChannel)) {
        this.currentChannel = null
      }
    },

    async loadMembers (channelId) {
      const auth = useAuthStore()
      if (!auth.me) return
      let result
      try {
        result = await api('GET', '/channels/' + channelId + '/members')
      } catch {
        return
      }

      this.members = this.members.filter((member) => member.channel !== channelId || member.user === auth.me.id)
      for (const item of result.data) {
        const user = this.getUser(item.userId)
        const data = {
          id: item.userId,
          nick: item.nick,
          firstName: item.firstName,
          lastName: item.lastName,
          status: item.status
        }
        if (user && user.id === auth.me.id) delete data.status
        if (user) Object.assign(user, data)
        else this.users.push(data)
        if (item.userId !== auth.me.id) {
          this.members.push({ channel: channelId, user: item.userId, state: item.state })
        }
      }
    },

    async acceptInvite (channelId) {
      try {
        await api('POST', '/channels/' + channelId + '/accept')
      } catch (error) {
        return error.message
      }
      await this.loadChannels()
      await this.loadMembers(channelId)
      return null
    },

    async declineInvite (channelId) {
      try {
        await api('POST', '/channels/' + channelId + '/decline')
      } catch (error) {
        return error.message
      }
      if (this.currentChannel === channelId) this.currentChannel = null
      await this.loadChannels()
      return null
    },

    async createChannel (name, isPrivate = false) {
      name = name.trim().toLowerCase()
      if (!name) return 'Zadajte názov kanála'
      try {
        const result = await api('POST', '/channels/join', { name, private: isPrivate, create: true })
        await this.loadChannels()
        this.currentChannel = result.channelId
        return null
      } catch (error) {
        return error.message
      }
    },

    async deleteChannel (channelId) {
      const result = await api('DELETE', '/channels/' + channelId)
      if (this.currentChannel === channelId) this.currentChannel = null
      await this.loadChannels()
      return result.message
    },

    async leaveChannel (channelId) {
      const result = await api('POST', '/channels/' + channelId + '/leave')
      if (this.currentChannel === channelId) this.currentChannel = null
      await this.loadChannels()
      return result.message
    },

    triggerIncomingMessage () {
      const auth = useAuthStore()
      let next = this.incoming.shift()
      if (!next) {
        const channelId = this.currentChannel || 1
        next = { channel: channelId, user: 2, text: '@' + auth.me.nick + ' nová správa na otestovanie notifikácií!' }
      }

      const now = Date.now()
      const msg = { id: newMockId(), channel: next.channel, user: next.user, time: now, text: next.text }
      this.messages.push(msg)

      const channel = this.getChannel(next.channel)
      if (channel) channel.lastMessage = now

      return msg
    },

    async executeCommand (rawText) {
      const auth = useAuthStore()
      const parts = rawText.trim().split(/\s+/)
      const cmd = parts[0].toLowerCase()
      const arg1 = parts[1]
      const arg2 = parts[2]
      const channel = this.getChannel(this.currentChannel)
      const isAdmin = channel && channel.admin === auth.me.id

      if (cmd === '/join') {
        if (!arg1) return { ok: false, message: 'Použitie: /join channelName [private]' }
        try {
          const result = await api('POST', '/channels/join', { name: arg1, private: arg2 === 'private' })
          await this.loadChannels()
          this.currentChannel = result.channelId
          return { ok: true, message: result.message }
        } catch (error) {
          return { ok: false, message: error.message }
        }
      }

      if (!channel) return { ok: false, message: 'Nie ste v žiadnom kanáli.' }
      if (this.isInvited(channel.id)) return { ok: false, message: 'V tomto kanáli ste zatiaľ iba pozvaný. Najprv prijmite pozvánku.' }

      if (cmd === '/invite' || cmd === '/revoke' || cmd === '/kick') {
        if (!arg1) return { ok: false, message: 'Použitie: ' + cmd + ' nickName' }
        try {
          const result = await api('POST', '/channels/' + channel.id + '/' + cmd.substring(1), { nick: arg1 })
          await this.loadMembers(channel.id)
          return { ok: true, message: result.message }
        } catch (error) {
          return { ok: false, message: error.message }
        }
      }

      if (cmd === '/list') {
        await this.loadMembers(channel.id)
        const list = this.channelMembers(channel.id)
        const formatted = list.map((m) => {
          const u = this.getUser(m.user)
          const role = m.user === channel.admin ? ' [správca]' : (m.state === 'invited' ? ' [pozvaný]' : '')
          return `@${u ? u.nick : m.user}${role}`
        }).join(', ')
        return { ok: true, message: `Členovia (#${channel.name}): ${formatted}` }
      }

      if (cmd === '/cancel') {
        try {
          return { ok: true, message: await this.leaveChannel(channel.id) }
        } catch (error) {
          return { ok: false, message: error.message }
        }
      }

      if (cmd === '/quit') {
        if (!isAdmin) return { ok: false, message: 'Iba správca môže zrušiť kanál príkazom /quit.' }
        try {
          return { ok: true, message: await this.deleteChannel(channel.id) }
        } catch (error) {
          return { ok: false, message: error.message }
        }
      }

      return { ok: false, message: `Neznámy príkaz: ${cmd}` }
    }
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useChannelsStore, import.meta.hot))
}
