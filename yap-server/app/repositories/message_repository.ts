import { DateTime } from 'luxon'
import type Channel from '#models/channel'
import Message from '#models/message'

// repository oddeluje databazove dopyty pre spravy od HTTP controllera
export default class MessageRepository {
  async paginateByChannel(channelId: number, page: number, perPage = 20) {
    return Message.query()
      .where('channelId', channelId)
      .preload('author')
      .orderBy('id', 'desc')
      .paginate(page, perPage)
  }

  async create(channel: Channel, userId: number, text: string) {
    const message = await Message.create({
      channelId: channel.id,
      userId,
      text,
    })

    // kvoli zaniku neaktivneho kanala po 30 dnoch
    channel.lastMessageAt = DateTime.now()
    await channel.save()

    await message.load('author')
    return message
  }
}
