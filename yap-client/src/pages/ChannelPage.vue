<template>
  <q-page :style-fn="pageHeight" class="column">
    <!--offline banner-->
    <q-banner v-if="me.status === 'offline'" dense class="bg-grey-9 text-grey-4 text-caption text-center">
      <q-icon name="cloud_off" size="16px" class="q-mr-xs text-grey-5" />
      Ste v stave <strong>Offline</strong>. Nové správy sa nezobrazujú. Po prepnutí do Online sa kanály automaticky aktualizujú.
    </q-banner>

    <div v-if="!channel" class="col flex flex-center text-grey-6 text-center q-pa-md">
      <div>
        <div class="text-h6 q-mb-xs">Žiadny otvorený kanál</div>
        <div>Vyberte si kanál v zozname alebo napíšte do príkazového riadka <code>/join nazov</code>.</div>
      </div>
    </div>

    <!--karta pozvanky-->
    <div v-else-if="isInvited(channel.id)" class="col flex flex-center">
      <div class="invite-card text-center">
        <div class="text-h6">Pozvánka do #{{ channel.name }}</div>
        <div class="text-grey-5 q-mb-md">
          Správca: @{{ getUser(channel.admin)?.nick }} ({{ channel.type === 'private' ? 'Súkromný' : 'Verejný' }})
        </div>
        <q-btn unelevated no-caps class="btn-yap q-mr-sm" label="Prijať pozvánku" @click="onAccept(channel.id)" />
        <q-btn flat no-caps color="grey-5" label="Odmietnuť" @click="onDecline(channel.id)" />
      </div>
    </div>

    <!--spravy kanala-->
    <div v-else ref="scrollBox" class="col scroll q-px-md">
      <q-infinite-scroll reverse :key="channel.id" @load="loadOlder">
        <template #loading>
          <div class="row justify-center q-my-md">
            <q-spinner-dots color="amber-5" size="32px" />
          </div>
        </template>

        <div
          v-for="message in visibleMessages"
          :key="message.id"
          class="message"
          :class="{ 'message-mention': isMentioned(message) }"
        >
          <span class="message-nick" :class="{ 'text-amber-5': message.user === me.id }">
            {{ getUser(message.user)?.nick }}
          </span>
          <span class="message-time">{{ formatTime(message.time) }}</span>
          <div>{{ message.text }}</div>
        </div>
      </q-infinite-scroll>
    </div>
  </q-page>
</template>

<script>
import { mapActions, mapState } from 'pinia'
import { useAuthStore } from 'src/stores/auth'
import { useChannelsStore } from 'src/stores/channels'

const PAGE_SIZE = 20

export default {
  data () {
    return {
      count: PAGE_SIZE,
      page: 1,
      hasMore: true,
      loading: false
    }
  },
  computed: {
    ...mapState(useAuthStore, ['me']),
    ...mapState(useChannelsStore, {
      channel: 'activeChannel',
      currentChannel: 'currentChannel',
      refresh: 'refresh'
    }),
    messages () {
      return this.channelMessages(this.currentChannel)
    },
    visibleMessages () {
      return this.messages.slice(-this.count)
    },
    //pri nacitani starsich sprav sa nescrolluje dole, iba ked pride nova
    lastMessageId () {
      const last = this.messages[this.messages.length - 1]
      return last ? last.id : null
    }
  },
  watch: {
    currentChannel: {
      immediate: true,
      handler () {
        this.reload()
      }
    },
    lastMessageId () {
      this.scrollToBottom()
    },
    //po prepnuti z offline nacitame spravy znova
    refresh () {
      this.reload()
    }
  },
  methods: {
    ...mapActions(useChannelsStore, [
      'getUser',
      'isInvited',
      'isMentioned',
      'channelMessages',
      'acceptInvite',
      'declineInvite',
      'loadMessages'
    ]),

    pageHeight (offset, height) {
      return { height: (height - offset) + 'px' }
    },

    //od zaciatku, prva strana sprav
    reload () {
      this.count = PAGE_SIZE
      this.page = 1
      this.hasMore = true
      this.fetchMessages()
    },

    //po prijati pozvanky sa nacitaju spravy
    async onAccept (channelId) {
      const error = await this.acceptInvite(channelId)
      if (error) {
        this.$q.notify({ message: error, color: 'negative', icon: 'error' })
        return
      }
      this.reload()
    },

    async onDecline (channelId) {
      const error = await this.declineInvite(channelId)
      if (error) this.$q.notify({ message: error, color: 'negative', icon: 'error' })
    },

    async fetchMessages () {
      const channelId = this.currentChannel
      //pozvany este nema pristup k spravam (server by vratil 403)
      if (!channelId || this.isInvited(channelId)) return
      this.loading = true
      const result = await this.loadMessages(channelId, this.page)
      this.loading = false
      if (channelId !== this.currentChannel) return
      this.hasMore = result.hasMore
      if (this.page === 1) this.scrollToBottom()
    },

    //infinite scroll, ked dojdu nacitane spravy tak sa stiahne dalsia strana
    async loadOlder (index, done) {
      const channelId = this.currentChannel
      if (this.loading) {
        setTimeout(() => done(), 300)
        return
      }
      if (this.count >= this.messages.length && this.hasMore) {
        this.page++
        await this.fetchMessages()
      }
      if (channelId !== this.currentChannel) return
      this.count += PAGE_SIZE
      done(this.count >= this.messages.length && !this.hasMore)
    },

    scrollToBottom () {
      this.$nextTick(() => {
        const box = this.$refs.scrollBox
        if (box) box.scrollTop = box.scrollHeight
      })
    },

    formatTime (time) {
      return new Date(time).toLocaleString('sk-SK', {
        day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit'
      })
    }
  }
}
</script>

<style scoped>
.invite-card {
  background: #1c2028;
  border: 1px solid rgba(251, 191, 36, 0.22);
  border-radius: 20px;
  padding: 28px 32px;
}

.message {
  padding: 6px 10px;
  margin: 2px 0;
  border-radius: 8px;
  border-left: 3px solid transparent;
}

.message-mention {
  background: rgba(251, 191, 36, 0.1);
}

.message-nick {
  font-weight: 700;
  margin-right: 8px;
}

.message-time {
  font-size: 11px;
  color: #64748b;
}

.btn-yap {
  background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%) !important;
  color: #12151b !important;
  font-weight: 800;
  border-radius: 12px;
}
</style>
