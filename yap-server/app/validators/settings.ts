import vine, { SimpleMessagesProvider } from '@vinejs/vine'

export const updateStatusValidator = vine.create({
  status: vine.enum(['online', 'dnd', 'offline'] as const),
})

updateStatusValidator.messagesProvider = new SimpleMessagesProvider({
  'status.required': 'Neplatný stav.',
  'status.enum': 'Neplatný stav.',
})

export const updateNotificationsValidator = vine.create({
  onlyMentions: vine.boolean(),
})
