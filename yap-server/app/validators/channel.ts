import vine, { SimpleMessagesProvider } from '@vinejs/vine'

export const joinChannelValidator = vine.create({
  name: vine
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{1,50}$/),
  private: vine.boolean().optional(),
  create: vine.boolean().optional(),
})

joinChannelValidator.messagesProvider = new SimpleMessagesProvider({
  'name.required': 'Zadajte názov kanála.',
  'name.regex': 'Názov kanála môže obsahovať iba písmená, čísla, - a _.',
})

export const channelMemberNickValidator = vine.create({
  nick: vine
    .string()
    .trim()
    .minLength(1)
    .maxLength(50)
    .transform((value) => value.replace(/^@/, '')),
})

channelMemberNickValidator.messagesProvider = new SimpleMessagesProvider({
  'nick.required': 'Zadajte prezývku používateľa.',
  'nick.minLength': 'Zadajte prezývku používateľa.',
})
