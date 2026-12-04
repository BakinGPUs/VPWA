import vine, { SimpleMessagesProvider } from '@vinejs/vine'

export const sendMessageValidator = vine.create({
  text: vine.string().trim().minLength(1).maxLength(2000),
})

sendMessageValidator.messagesProvider = new SimpleMessagesProvider({
  'text.required': 'Správa je prázdna.',
  'text.minLength': 'Správa je prázdna.',
  'text.maxLength': 'Správa je príliš dlhá (max 2000 znakov).',
})

export const typingMessageValidator = vine.create({
  text: vine.string().maxLength(2000).nullable().optional(),
})
