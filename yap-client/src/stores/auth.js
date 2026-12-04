import { defineStore, acceptHMRUpdate } from 'pinia'
import { api, getToken, setToken } from 'src/api'
import { useChannelsStore } from 'src/stores/channels'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    me: null,
    status: 'pending',
    onlyMe: false,
    offlineSince: 0
  }),

  getters: {
    isAuthenticated: (state) => state.me !== null
  },

  actions: {
    applySession (user, token, isRestore = false) {
      setToken(token)
      const channelsStore = useChannelsStore()
      const savedOffline = isRestore ? Number(sessionStorage.getItem('offlineSince') || 0) : 0

      let effectiveStatus = 'online'
      if (isRestore && savedOffline && user.status === 'offline') {
        effectiveStatus = 'offline'
        this.offlineSince = savedOffline
      } else if (user.status === 'dnd') {
        effectiveStatus = 'dnd'
        this.offlineSince = 0
        sessionStorage.removeItem('offlineSince')
      } else {
        effectiveStatus = 'online'
        this.offlineSince = 0
        sessionStorage.removeItem('offlineSince')
        api('PUT', '/account/status', { status: 'online' }).catch(() => {})
      }

      const meUser = { ...user, status: effectiveStatus }
      this.me = meUser
      this.onlyMe = !!user.notifyOnlyMentions
      this.status = 'success'

      channelsStore.upsertUser(meUser)
      channelsStore.currentChannel = null
    },

    async login (email, password) {
      try {
        this.status = 'pending'
        const result = await api('POST', '/auth/login', { email, password })
        this.applySession(result.data.user, result.data.token, false)
        await useChannelsStore().loadChannels()
        return null
      } catch (error) {
        this.status = 'error'
        return error.message
      }
    },

    async register (firstName, lastName, nick, email, password) {
      if (!firstName || !lastName || !nick || !email || !password) {
        return 'Vyplňte všetky polia'
      }
      try {
        this.status = 'pending'
        const result = await api('POST', '/auth/signup', {
          fullName: firstName + ' ' + lastName,
          firstName,
          lastName,
          nick,
          email,
          password,
          passwordConfirmation: password
        })
        this.applySession(result.data.user, result.data.token, false)
        await useChannelsStore().loadChannels()
        return null
      } catch (error) {
        this.status = 'error'
        return error.message
      }
    },

    // po refreshi stranky obnovime prihlasenie podla ulozeneho tokenu
    async restoreSession () {
      const token = getToken()
      if (!token) {
        this.status = 'success'
        return false
      }
      try {
        this.status = 'pending'
        const result = await api('GET', '/account/profile')
        this.applySession(result.data, token, true)
        await useChannelsStore().loadChannels()
        return true
      } catch {
        setToken(null)
        this.me = null
        this.status = 'error'
        return false
      }
    },

    async logout () {
      const channelsStore = useChannelsStore()
      if (channelsStore.currentChannel) {
        channelsStore.stopTyping(channelsStore.currentChannel)
      }
      try {
        await api('PUT', '/account/status', { status: 'offline' })
        await api('POST', '/account/logout')
      } catch {
      }
      sessionStorage.removeItem('offlineSince')
      setToken(null)
      this.me = null
      this.offlineSince = 0
      this.status = 'success'
      channelsStore.resetOnLogout()
    },

    async setStatus (newStatus) {
      if (!this.me) return null
      const channelsStore = useChannelsStore()
      const wasOffline = this.me.status === 'offline'

      try {
        await api('PUT', '/account/status', { status: newStatus })
      } catch (error) {
        return error.message
      }

      this.me.status = newStatus
      channelsStore.updateUserStatus(this.me.id, newStatus)

      if (newStatus === 'offline') {
        const since = Date.now()
        this.offlineSince = since
        sessionStorage.setItem('offlineSince', String(since))
      } else {
        this.offlineSince = 0
        sessionStorage.removeItem('offlineSince')
      }

      if (wasOffline && newStatus !== 'offline') {
        await channelsStore.loadChannels()
        if (channelsStore.currentChannel) {
          await channelsStore.loadMembers(channelsStore.currentChannel)
        }
        channelsStore.refresh++
      }
      return null
    },

    async saveOnlyMe (value) {
      this.onlyMe = value
      try {
        await api('PUT', '/account/notifications', { onlyMentions: value })
        return null
      } catch (error) {
        return error.message
      }
    }
  }
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useAuthStore, import.meta.hot))
}
