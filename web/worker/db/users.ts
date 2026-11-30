import { z } from 'zod'
import { read, write } from './run'

const userRow = z.strictObject({ id: z.number(), email: z.string(), name: z.string() })

export const userByEmail = read('SELECT id, email, name FROM user WHERE email = ?', userRow, (email: string) => [email])
export const insertUser = write('INSERT INTO user (email, name, created_at, updated_at) VALUES (?, ?, ?, ?)', (email: string, name: string, now: string) => [email, name, now, now])
