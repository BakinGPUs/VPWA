import { BaseChannel, SocketResponseError } from '@rlanz/socket'
import type { AuthenticatedSocket, MiddlewareContext } from '@rlanz/socket/types'
import { onMessage } from '@rlanz/socket/decorators'
import User from '#models/user'
import ChannelMember from '#models/channel_member'
import { statusChanged, typing } from '#services/notify'
import { typingMessageValidator } from '#validators/message'

type SocketUser = { id: number; nick: string | null }

const activeSockets = new Map<number, Set<string>>()
const offlineTimers = new Map<number, ReturnType<typeof setTimeout>>()

//kazdy user pocuva iba svoj kanal users/:id
async function onlyMe(ctx: MiddlewareContext<SocketUser>, next: () => Promise<void>) {
  const user = ctx.socket.getUserOrFail()
  if (String(user.id) !== ctx.params.id) {
    throw new SocketResponseError('Nemáte prístup.')
  }
  await next()
}

export default class UserChannel extends BaseChannel<SocketUser> {
  static pattern = 'users/:id'
  static middlewares = [onlyMe]

  async onJoin(socket: AuthenticatedSocket<SocketUser>) {
    const user = socket.getUserOrFail()
    const pending = offlineTimers.get(user.id)
    if (pending) {
      clearTimeout(pending)
      offlineTimers.delete(user.id)
    }

    let sockets = activeSockets.get(user.id)
    if (!sockets) {
      sockets = new Set()
      activeSockets.set(user.id, sockets)
    }
    sockets.add(socket.id)
  }

  //ked user zavrie poslednu kartu prehliadaca, po chvili ho prepneme do offline
  async onLeave(socket: AuthenticatedSocket<SocketUser>) {
    const user = socket.user
    if (!user) return

    const sockets = activeSockets.get(user.id)
    if (sockets) {
      sockets.delete(socket.id)
      if (sockets.size > 0) return
      activeSockets.delete(user.id)
    }

    const timer = setTimeout(async () => {
      offlineTimers.delete(user.id)
      if (activeSockets.has(user.id)) return

      const dbUser = await User.find(user.id)
      if (dbUser && dbUser.status === 'online') {
        dbUser.status = 'offline'
        await dbUser.save()
        await statusChanged(dbUser.id, 'offline')
      }
    }, 3000)

    offlineTimers.set(user.id, timer)
  }

  //nahlad pisania posiela klient cez websocket, nie cez http
  @onMessage('typing')
  async typing(socket: AuthenticatedSocket<SocketUser>, data: any) {
    const user = socket.getUserOrFail()
    const channelId = Number(data?.channelId)
    const member = await ChannelMember.query()
      .where('channelId', channelId)
      .where('userId', user.id)
      .where('state', 'joined')
      .first()
    if (!member) {
      throw new SocketResponseError('nie si clenom kanala')
    }

    const payload = await typingMessageValidator.validate({ text: data?.text })
    await typing(channelId, user.id, user.nick, payload.text || '')
  }
}
