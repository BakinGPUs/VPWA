import { DateTime } from 'luxon'
import Channel from '#models/channel'
import ChannelMember from '#models/channel_member'
import KickVote from '#models/kick_vote'
import User from '#models/user'

// repository oddeluje databazove dopyty pre kanaly, clenov a kick hlasy od controllera
export default class ChannelRepository {
  async deleteExpired() {
    await Channel.deleteExpired()
  }

  async findByIdOrFail(id: number) {
    return Channel.findOrFail(id)
  }

  async findByName(name: string) {
    return Channel.findBy('name', name)
  }

  async findUserByNick(nick: string) {
    return User.findBy('nick', nick)
  }

  async findMember(channelId: number, userId: number) {
    return ChannelMember.query().where('channelId', channelId).where('userId', userId).first()
  }

  async findJoinedMember(channelId: number, userId: number) {
    return ChannelMember.query()
      .where('channelId', channelId)
      .where('userId', userId)
      .where('state', 'joined')
      .first()
  }

  async listUserChannels(userId: number) {
    await Channel.deleteExpired()

    const members = await ChannelMember.query()
      .where('userId', userId)
      .whereIn('state', ['joined', 'invited'])
      .preload('channel')

    const result = members.map((member) => ({
      id: member.channel.id,
      name: member.channel.name,
      type: member.channel.type,
      adminId: member.channel.adminId,
      lastMessageAt: member.channel.lastMessageAt,
      state: member.state,
    }))

    result.sort((a, b) => {
      if (a.state !== b.state) return a.state === 'invited' ? -1 : 1
      return b.lastMessageAt.toMillis() - a.lastMessageAt.toMillis()
    })

    return result
  }

  async listChannelMembers(channelId: number) {
    const members = await ChannelMember.query()
      .where('channelId', channelId)
      .whereIn('state', ['joined', 'invited'])
      .preload('user')

    return members.map((member) => ({
      userId: member.user.id,
      nick: member.user.nick,
      firstName: member.user.firstName,
      lastName: member.user.lastName,
      status: member.user.status,
      state: member.state,
    }))
  }

  async createWithAdmin(name: string, isPrivate: boolean, adminId: number) {
    const channel = await Channel.create({
      name,
      type: isPrivate ? 'private' : 'public',
      adminId,
      lastMessageAt: DateTime.now(),
    })
    await ChannelMember.create({ channelId: channel.id, userId: adminId, state: 'joined' })
    return channel
  }

  async addMember(channelId: number, userId: number, state: 'joined' | 'invited') {
    return ChannelMember.create({ channelId, userId, state })
  }

  async unbanAndInvite(member: ChannelMember) {
    member.state = 'invited'
    await member.save()
    await KickVote.query()
      .where('channelId', member.channelId)
      .where('userId', member.userId)
      .delete()
  }

  async banMember(member: ChannelMember) {
    member.state = 'banned'
    await member.save()
  }

  async addKickVote(channelId: number, targetUserId: number, voterId: number) {
    const existing = await KickVote.query()
      .where('channelId', channelId)
      .where('userId', targetUserId)
      .where('voterId', voterId)
      .first()

    if (existing) {
      return { alreadyVoted: true, count: 0 }
    }

    await KickVote.create({ channelId, userId: targetUserId, voterId })
    const votes = await KickVote.query()
      .where('channelId', channelId)
      .where('userId', targetUserId)

    return { alreadyVoted: false, count: votes.length }
  }
}
