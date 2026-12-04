import { boot } from 'quasar/wrappers'
import { watch } from 'vue'
import { getToken } from 'src/api'
import { connectSocket, disconnectSocket, onEvent } from 'src/socket'
import { useAuthStore } from 'src/stores/auth'
import { useChannelsStore } from 'src/stores/channels'

// prepojenie prihlaseneho pouzivatela s websocket spojenim a realtime eventmi
export default boot(({ store }) => {
  const auth = useAuthStore(store)
  const channels = useChannelsStore(store)

  onEvent('message:new', (data) => {
    channels.handleIncomingMessage(data)
  })

  onEvent('typing', (data) => {
    channels.handleTypingEvent(data)
  })

  onEvent('reconnect', () => {
    channels.handleReconnect()
  })

  onEvent('status:changed', (data) => {
    channels.updateUserStatus(data.userId, data.status)
  })

  onEvent('channels:changed', async () => {
    if (!auth.me) return
    await channels.loadChannels()
    if (channels.currentChannel) {
      await channels.loadMembers(channels.currentChannel)
    }
  })

  setInterval(() => {
    channels.cleanupStaleTyping()
  }, 2000)

  watch(
    () => auth.me?.id,
    (userId, previousUserId) => {
      if (previousUserId !== undefined && previousUserId !== userId) {
        disconnectSocket()
      }
      if (userId !== undefined) {
        const token = getToken()
        if (token) connectSocket(token, userId)
      }
    }
  )
})
