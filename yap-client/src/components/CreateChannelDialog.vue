<template>
  <!--dialog na vytvorenie kanala cez UI (to iste ako /join nazov [private])-->
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="bg-grey-9 text-white" style="min-width: 320px; border-radius: 16px; border: 1px solid rgba(251, 191, 36, 0.22)">
      <q-card-section>
        <div class="text-h6">Nový kanál</div>
        <div class="text-caption text-grey-4">Vytvorenie kanála cez používateľské rozhranie</div>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <q-input
          v-model="name"
          label="Názov kanála"
          dark
          outlined
          dense
          color="amber-7"
          autofocus
          class="q-mb-md"
          @keyup.enter="create"
        />
        <q-toggle
          v-model="isPrivate"
          label="Súkromný kanál (private)"
          color="amber-7"
          dark
        />
      </q-card-section>

      <q-card-actions align="right" class="q-pa-md">
        <q-btn flat label="Zrušiť" color="grey-4" no-caps v-close-popup />
        <q-btn unelevated class="btn-yap" label="Vytvoriť" no-caps @click="create" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { mapActions } from 'pinia'
import { useChannelsStore } from 'src/stores/channels'

export default {
  props: {
    modelValue: Boolean
  },
  emits: ['update:modelValue'],
  data () {
    return {
      name: '',
      isPrivate: false
    }
  },
  methods: {
    ...mapActions(useChannelsStore, ['createChannel']),

    async create () {
      const err = await this.createChannel(this.name, this.isPrivate)
      if (err) {
        this.$q.notify({ message: err, color: 'negative', icon: 'error' })
        return
      }
      this.$q.notify({ message: `Kanál #${this.name} bol vytvorený.`, color: 'positive', icon: 'check_circle' })
      this.name = ''
      this.isPrivate = false
      this.$emit('update:modelValue', false)
    }
  }
}
</script>

<style scoped>
.btn-yap {
  background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%) !important;
  color: #12151b !important;
  font-weight: 800;
  border-radius: 12px;
}
</style>
