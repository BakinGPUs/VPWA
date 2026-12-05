<template>
  <!--zivy nahlad toho co niekto prave pise (text chodi cez websocket)-->
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="bg-grey-9 text-white" style="min-width: 340px; max-width: 480px; border-radius: 16px; border: 1px solid rgba(251, 191, 36, 0.3)">
      <q-card-section class="row items-center justify-between">
        <div>
          <div class="text-subtitle1 text-bold text-amber-5 row items-center">
            <q-spinner-dots size="16px" class="q-mr-xs" />
            Živý náhľad rozpísanej správy
          </div>
          <div class="text-caption text-grey-4">
            Od: @{{ previewUser?.nick }} ({{ previewUser?.firstName }} {{ previewUser?.lastName }})
          </div>
        </div>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>

      <q-card-section class="q-pt-none">
        <div class="live-preview-box q-pa-md rounded-borders">
          <span class="preview-text">{{ previewText }}</span>
          <span class="blinking-cursor">|</span>
        </div>
        <div class="text-caption text-grey-5 q-mt-sm row items-center">
          <q-icon name="visibility" size="14px" class="q-mr-xs text-amber-5" />
          Text sa aktualizuje v reálnom čase ešte pred odoslaním.
        </div>
      </q-card-section>

      <q-card-actions align="right" class="q-pa-sm">
        <q-btn flat label="Zavrieť" color="amber-5" no-caps v-close-popup />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { mapActions, mapState } from 'pinia'
import { useChannelsStore } from 'src/stores/channels'

export default {
  props: {
    modelValue: Boolean,
    //{ channel, user } koho nahlad pozerame
    typer: Object
  },
  emits: ['update:modelValue'],
  computed: {
    ...mapState(useChannelsStore, ['typing']),
    previewUser () {
      return this.typer ? this.getUser(this.typer.user) : null
    },
    //rozpisany text, meni sa naziv cez websocket
    previewText () {
      const typer = this.typer
      if (!typer) return ''
      const entry = this.typing.find(t => t.channel === typer.channel && t.user === typer.user)
      return entry ? entry.text : '(správa bola odoslaná alebo zmazaná)'
    }
  },
  methods: {
    ...mapActions(useChannelsStore, ['getUser'])
  }
}
</script>

<style scoped>
.live-preview-box {
  background: #161920;
  border: 1px solid rgba(251, 191, 36, 0.2);
  min-height: 80px;
  font-family: monospace;
  font-size: 14px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.blinking-cursor {
  animation: blink 1s step-start infinite;
  color: #fbbf24;
  font-weight: bold;
}

@keyframes blink {
  50% { opacity: 0; }
}
</style>
