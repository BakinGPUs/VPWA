import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import ChannelRepository from '#repositories/channel_repository'
import { channelsChanged, channelUserIds } from '#services/notify'
import { channelMemberNickValidator, joinChannelValidator } from '#validators/channel'

@inject()
export default class ChannelsController {
  constructor(private channelRepository: ChannelRepository) {}

  //moje kanaly, pozvanky su hore
  async index({ auth }: HttpContext) {
    const user = auth.getUserOrFail()
    const data = await this.channelRepository.listUserChannels(user.id)
    return { data }
  }

  //clenovia kanala, vidi ich iba clen
  async members({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)

    const me = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!me) {
      return response.forbidden({ message: 'Nie ste členom tohto kanála.' })
    }

    const data = await this.channelRepository.listChannelMembers(channel.id)
    return { data }
  }

  //prijatie pozvanky
  async accept({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const member = await this.channelRepository.findMember(params.id, user.id)
    if (!member || member.state !== 'invited') {
      return response.badRequest({ message: 'Do tohto kanála nemáte pozvánku.' })
    }
    member.state = 'joined'
    await member.save()
    channelsChanged(await channelUserIds(member.channelId))
    return { message: 'Pozvánka prijatá.' }
  }

  //odmietnutie pozvanky
  async decline({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const member = await this.channelRepository.findMember(params.id, user.id)
    if (!member || member.state !== 'invited') {
      return response.badRequest({ message: 'Do tohto kanála nemáte pozvánku.' })
    }
    const channelId = member.channelId
    await member.delete()
    channelsChanged(await channelUserIds(channelId))
    return { message: 'Pozvánka odmietnutá.' }
  }

  //pridanie do kanala alebo vytvorenie noveho (/join nazov [private])
  async join({ auth, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const payload = await request.validateUsing(joinChannelValidator)
    const name = payload.name
    const isPrivate = payload.private === true

    await this.channelRepository.deleteExpired()
    let channel = await this.channelRepository.findByName(name)

    if (!channel) {
      channel = await this.channelRepository.createWithAdmin(name, isPrivate, user.id)
      return { message: `Kanál #${name} (${channel.type}) bol vytvorený.`, channelId: channel.id }
    }

    if (payload.create === true) {
      return response.badRequest({ message: 'Kanál s týmto názvom už existuje.' })
    }

    const member = await this.channelRepository.findMember(channel.id, user.id)
    if (member && member.state === 'banned') {
      return response.forbidden({ message: `V kanáli #${name} máte trvalý ban.` })
    }
    if (member && member.state === 'joined') {
      return { message: `Prešli ste do kanála #${name}.`, channelId: channel.id }
    }
    if (member && member.state === 'invited') {
      member.state = 'joined'
      await member.save()
      channelsChanged(await channelUserIds(channel.id))
      return { message: `Prijali ste pozvánku do kanála #${name}.`, channelId: channel.id }
    }
    if (channel.type === 'private') {
      return response.forbidden({ message: `Kanál #${name} je súkromný. Pridať vás môže iba správca.` })
    }

    await this.channelRepository.addMember(channel.id, user.id, 'joined')
    channelsChanged(await channelUserIds(channel.id))
    return { message: `Pripojili ste sa do kanála #${name}.`, channelId: channel.id }
  }

  //opustenie kanala (/cancel), ked odide spravca tak kanal zanika
  async leave({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)
    const member = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!member) {
      return response.badRequest({ message: 'Nie ste členom tohto kanála.' })
    }

    if (channel.adminId === user.id) {
      const ids = await channelUserIds(channel.id)
      await channel.delete()
      channelsChanged(ids)
      return { message: `Kanál #${channel.name} zanikol (správca ho opustil).` }
    }

    await member.delete()
    channelsChanged(await channelUserIds(channel.id))
    return { message: `Opustili ste kanál #${channel.name}.` }
  }

  //zrusenie kanala (/quit), iba spravca
  async destroy({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)
    if (channel.adminId !== user.id) {
      return response.forbidden({ message: 'Iba správca môže zrušiť kanál.' })
    }
    const ids = await channelUserIds(channel.id)
    await channel.delete()
    channelsChanged(ids)
    return { message: `Kanál #${channel.name} bol zrušený.` }
  }

  //pozvanie do kanala (/invite nick)
  async invite({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)
    const me = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!me) {
      return response.forbidden({ message: 'Nie ste členom tohto kanála.' })
    }

    const isAdmin = channel.adminId === user.id
    if (channel.type === 'private' && !isAdmin) {
      return response.forbidden({ message: 'Do súkromného kanála môže pozývať iba správca.' })
    }

    const { nick } = await request.validateUsing(channelMemberNickValidator)
    const target = await this.channelRepository.findUserByNick(nick)
    if (!target) {
      return response.badRequest({ message: `Používateľ ${nick} neexistuje.` })
    }

    const member = await this.channelRepository.findMember(channel.id, target.id)
    if (member && member.state === 'banned') {
      if (!isAdmin) {
        return response.forbidden({ message: 'Používateľ má ban. Prístup mu môže obnoviť iba správca.' })
      }
      await this.channelRepository.unbanAndInvite(member)
      channelsChanged(await channelUserIds(channel.id))
      return { message: `Ban zrušený. Používateľ @${target.nick} dostal novú pozvánku.` }
    }
    if (member && member.state === 'joined') {
      return response.badRequest({ message: `Používateľ @${target.nick} už je členom kanála.` })
    }
    if (member && member.state === 'invited') {
      return response.badRequest({ message: `Používateľ @${target.nick} už má pozvánku.` })
    }

    await this.channelRepository.addMember(channel.id, target.id, 'invited')
    channelsChanged(await channelUserIds(channel.id))
    return { message: `Používateľ @${target.nick} bol pozvaný do kanála.` }
  }

  //odobratie z private kanala (/revoke nick), iba spravca
  async revoke({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)
    if (channel.type !== 'private' || channel.adminId !== user.id) {
      return response.forbidden({ message: 'Príkaz /revoke môže použiť iba správca v súkromnom kanáli.' })
    }

    const { nick } = await request.validateUsing(channelMemberNickValidator)
    const target = await this.channelRepository.findUserByNick(nick)
    if (!target) {
      return response.badRequest({ message: `Používateľ ${nick} neexistuje.` })
    }
    if (target.id === user.id) {
      return response.badRequest({ message: 'Nemôžete odobrať samého seba.' })
    }

    const member = await this.channelRepository.findMember(channel.id, target.id)
    if (!member) {
      return response.badRequest({ message: `Používateľ @${target.nick} nie je v tomto kanáli.` })
    }

    await member.delete()
    channelsChanged([target.id, ...(await channelUserIds(channel.id))])
    return { message: `Používateľ @${target.nick} bol odobratý z kanála.` }
  }

  //vyhodenie z public kanala (/kick nick)
  async kick({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await this.channelRepository.findByIdOrFail(params.id)
    if (channel.type !== 'public') {
      return response.badRequest({ message: 'Príkaz /kick je dostupný iba vo verejných kanáloch.' })
    }

    const me = await this.channelRepository.findJoinedMember(channel.id, user.id)
    if (!me) {
      return response.forbidden({ message: 'Nie ste členom tohto kanála.' })
    }

    const { nick } = await request.validateUsing(channelMemberNickValidator)
    const target = await this.channelRepository.findUserByNick(nick)
    if (!target) {
      return response.badRequest({ message: `Používateľ ${nick} neexistuje.` })
    }
    if (target.id === user.id) {
      return response.badRequest({ message: 'Nemôžete vyhodiť samého seba.' })
    }
    if (target.id === channel.adminId) {
      return response.badRequest({ message: 'Správcu kanála nie je možné vyhodiť.' })
    }

    const member = await this.channelRepository.findJoinedMember(channel.id, target.id)
    if (!member) {
      return response.badRequest({ message: `Používateľ @${target.nick} nie je členom kanála.` })
    }

    if (channel.adminId === user.id) {
      await this.channelRepository.banMember(member)
      channelsChanged([target.id, ...(await channelUserIds(channel.id))])
      return { message: `Správca natrvalo zabanoval používateľa @${target.nick}.` }
    }

    const voteResult = await this.channelRepository.addKickVote(channel.id, target.id, user.id)
    if (voteResult.alreadyVoted) {
      return response.badRequest({ message: `Za vyhodenie @${target.nick} ste už hlasovali.` })
    }

    if (voteResult.count >= 3) {
      await this.channelRepository.banMember(member)
      channelsChanged([target.id, ...(await channelUserIds(channel.id))])
      return { message: `Používateľ @${target.nick} dostal trvalý ban (${voteResult.count}/3 hlasov).` }
    }

    return { message: `Hlas za vyhodenie @${target.nick} zaznamenaný (${voteResult.count}/3).` }
  }
}
