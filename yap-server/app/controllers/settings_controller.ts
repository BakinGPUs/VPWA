import type { HttpContext } from '@adonisjs/core/http'
import { statusChanged } from '#services/notify'
import { updateNotificationsValidator, updateStatusValidator } from '#validators/settings'

export default class SettingsController {
  //zmena stavu (online / dnd / offline), ostatni to hned uvidia
  async status({ auth, request }: HttpContext) {
    const user = auth.getUserOrFail()
    const { status } = await request.validateUsing(updateStatusValidator)

    user.status = status
    await user.save()
    await statusChanged(user.id, status)
    return { message: 'Stav zmenený.', status: status }
  }

  //notifikacie iba pre spravy adresovane mne (@nick)
  async notifications({ auth, request }: HttpContext) {
    const user = auth.getUserOrFail()
    const { onlyMentions } = await request.validateUsing(updateNotificationsValidator)
    user.notifyOnlyMentions = onlyMentions
    await user.save()
    return { message: 'Nastavenie uložené.', onlyMentions: user.notifyOnlyMentions }
  }
}
