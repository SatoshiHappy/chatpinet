import { z } from 'zod'
import { read, write } from './run'

/** 新しく作る user の名前(メールの @ の前。ログインと v1 の取り込みが同じ規則で作る) */
export const nameOf = (email: string) => email.split('@')[0] || email

const userRow = z.strictObject({ id: z.number(), email: z.string(), name: z.string() })

export const userByEmail = read('SELECT id, email, name FROM user WHERE email = ?', userRow, (email: string) => [email])
export const insertUser = write('INSERT INTO user (email, name, created_at, updated_at) VALUES (?, ?, ?, ?)', (email: string, name: string, now: string) => [email, name, now, now])
