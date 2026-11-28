// Local, scheduled push reminders before each deadline, in the member's language and time zone.
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { translate, type Lang } from './i18n'
import { fmtLocal, type Rates } from './money'
import { CircleStatus, deadlineOf, hasPaid, owedNow, type CircleView } from './turn'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
})

export async function ensureNotificationPermission() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Payment reminders',
      // eslint-disable-next-line import/namespace -- re-exported via `export *`, which the import plugin cannot follow
      importance: Notifications.AndroidImportance.HIGH,
    })
  }
  const cur = await Notifications.getPermissionsAsync()
  if (cur.granted) return true
  const req = await Notifications.requestPermissionsAsync()
  return req.granted
}

/** Re-schedules reminders 24 h and 1 h before every unpaid deadline (for 2-minute demo rounds: 60 s before). */
export async function scheduleReminders(views: CircleView[], wallet: string, lang: Lang, currency: string, rates?: Rates) {
  try {
    if (!(await ensureNotificationPermission())) return 0
    await Notifications.cancelAllScheduledNotificationsAsync()
    const now = Date.now()
    let n = 0
    for (const v of views) {
      const c = v.circle
      if (c.status !== CircleStatus.Active) continue
      const me = v.members.find((m) => m.wallet === wallet)
      if (!me || hasPaid(me, c.currentRound)) continue
      const due = Number(deadlineOf(c)) * 1000
      const amount = fmtLocal(owedNow(c, me), currency, rates)
      const offsets: [number, 'reminder24' | 'reminder1'][] =
        Number(c.roundSecs) >= 2 * 86_400 ? [[86_400_000, 'reminder24'], [3_600_000, 'reminder1']] : Number(c.roundSecs) >= 7_200 ? [[3_600_000, 'reminder1']] : [[60_000, 'reminder1']]
      for (const [off, key] of offsets) {
        const at = due - off
        if (at <= now + 5_000) continue
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Turn',
            body: translate(lang, key, { circle: c.localName || 'Circle', amount }),
            data: { circle: v.address },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: 'reminders' },
        })
        n++
      }
    }
    return n
  } catch {
    return 0
  }
}
