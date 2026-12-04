import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import ChannelRepository from '#repositories/channel_repository'
import MessageRepository from '#repositories/message_repository'
import MessageTransformer from '#transformers/message_transformer'
import { newMessage, typing } from '#services/notify'
import { sendMessageValidator, typingMessageValidator } from '#validators/message'

@inject()
export default class MessagesController {
  constructor(
    private channelRepository: ChannelRepository,
    private messageRepository: MessageRepository
  ) {}

  //spravy kanala po strankach, najnovsie su na 1. strane (kvoli infinite scrollu)
  async index({ auth, params, request, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)

    const member = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!member) {
      return response.forbidden({ message: 'nie si clenom kanala' })
    }

    const page = request.input('page', 1)
    const messages = await this.messageRepository.paginateByChannel(channel.id, page, 20)

    return serialize(MessageTransformer.paginate(messages.all(), messages.getMeta()))
  }

  //nova sprava do kanala, moze poslat iba clen
  async store({ auth, params, request, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)

    const member = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!member) {
      return response.forbidden({ message: 'Nie ste členom tohto kanála.' })
    }

    const { text } = await request.validateUsing(sendMessageValidator)
    const message = await this.messageRepository.create(channel, user.id, text)

    await newMessage(message)
    return serialize(MessageTransformer.transform(message))
  }

  //kto prave pise, rozpisany text sa posle ostatnym (prazdny text = prestal pisat)
  async typing({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const member = await this.channelRepository.findJoinedMember(params.id, user.id)
    if (!member) {
      return response.forbidden({ message: 'Nie ste členom tohto kanála.' })
    }

    const payload = await request.validateUsing(typingMessageValidator)
    const text = payload.text || ''
    await typing(member.channelId, user.id, user.nick, text)
    return { ok: true }
  }
}
