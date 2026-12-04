import { UserSchema } from '#database/schema'
import hash from '@adonisjs/core/services/hash'
import { compose } from '@adonisjs/core/helpers'
import { hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import { type AccessToken, DbAccessTokensProvider } from '@adonisjs/auth/access_tokens'
import Channel from '#models/channel'
import ChannelMember from '#models/channel_member'
import Message from '#models/message'

// hash sa nacita az pri pouziti, lebo socket kanaly importuju model pred bootom appky
export default class User extends compose(UserSchema, withAuthFinder(() => hash.use())) {
  static accessTokens = DbAccessTokensProvider.forModel(User)
  declare currentAccessToken?: AccessToken

  @hasMany(() => Channel, { foreignKey: 'adminId' })
  declare ownedChannels: HasMany<typeof Channel>

  @hasMany(() => ChannelMember)
  declare memberships: HasMany<typeof ChannelMember>

  @hasMany(() => Message)
  declare sentMessages: HasMany<typeof Message>

  get initials() {
    const [first, last] = this.fullName ? this.fullName.split(' ') : this.email.split('@')
    if (first && last) {
      return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
    }
    return `${first.slice(0, 2)}`.toUpperCase()
  }
}
