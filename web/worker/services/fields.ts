// フィールドを API の形にする(GET /api/modules と、知らないフィールドの断りの detail = 要求 R9 で同じ形を使う)
import type { fieldsOfModule } from '../db/modules'

type FieldRow = ReturnType<typeof fieldsOfModule>['schema']['_zod']['output']

export const fieldView = (f: FieldRow) => ({ id: f.id, name: f.name, label: f.label, description: f.description, type: f.type, archived: f.archived_at !== null })
