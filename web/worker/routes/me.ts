import { isBackupStale } from '../domain/store'
import { route } from '../http/define'
import { LAST_EXPORT_AT, metaOf } from '../db/meta'
import { ok, transactOk } from '../db/run'

export const meRoutes = [
  route('GET /api/me', (c) => {
    const user = c.get('user')
    const last = transactOk(c.get('db'), (t) => t.first(metaOf(LAST_EXPORT_AT)))
    return ok({ id: user.id, email: user.email, name: user.name, backupStale: isBackupStale(last?.value ?? null, Date.now()) })
  }),
]
