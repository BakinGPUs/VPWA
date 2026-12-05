<template>
  <!--pravy panel so zoznamom clenov kanala (/list)-->
  <q-drawer
    :model-value="modelValue"
    side="right"
    bordered
    :width="240"
    class="yap-drawer"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="row items-center justify-between q-pa-sm">
      <div class="drawer-title">Členovia kanála</div>
      <q-btn flat round dense icon="close" size="sm" @click="$emit('update:modelValue', false)" />
    </div>

    <q-list dense class="q-px-xs">
      <q-item v-for="member in members" :key="member.user" class="rounded-borders q-my-xs">
        <q-item-section avatar style="min-width: 32px">
          <q-icon
            name="circle"
            size="10px"
            :class="statusColorClass(getUser(member.user)?.status)"
          />
        </q-item-section>
        <q-item-section>
          <q-item-label class="text-body2">
            {{ getUser(member.user)?.nick }}
          </q-item-label>
          <q-item-label caption class="text-grey-5">
            {{ getUser(member.user)?.firstName }} {{ getUser(member.user)?.lastName }}
          </q-item-label>
        </q-item-section>
        <q-item-section side>
          <q-badge
            v-if="channel && member.user === channel.admin"
            color="amber-8"
            text-color="dark"
            label="správca"
            class="text-bold"
          />
          <q-badge
            v-else-if="member.state === 'invited'"
            color="grey-7"
            label="pozvaný"
          />
        </q-item-section>
      </q-item>
    </q-list>

    <div class="q-pa-sm text-caption text-grey-6 text-center">
      Tip: Príkazom <code>/invite nick</code> pozvete používateľa do tohto kanála.
    </div>
  </q-drawer>
</template>

<script>
import { mapActions, mapState } from 'pinia'
import { useChannelsStore } from 'src/stores/channels'

export default {
  props: {
    modelValue: Boolean
  },
  emits: ['update:modelValue'],
  computed: {
    ...mapState(useChannelsStore, {
      channel: 'activeChannel',
      currentChannel: 'currentChannel'
    }),
    members () {
      return this.currentChannel ? this.channelMembers(this.currentChannel) : []
    }
  },
  methods: {
    ...mapActions(useChannelsStore, ['getUser', 'channelMembers']),

    statusColorClass (status) {
      if (status === 'online') return 'text-positive'
      if (status === 'dnd') return 'text-warning'
      return 'text-grey-6'
    }
  }
}
</script>

<style scoped>
.yap-drawer {
  background: #1c2028;
}

.drawer-title {
  font-size: 11px;
  font-weight: 700;
  color: #fbbf24;
  text-transform: uppercase;
  letter-spacing: 1.2px;
}
</style>
