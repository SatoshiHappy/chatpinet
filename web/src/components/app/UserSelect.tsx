// 設定の「誰の設定」(見た目.md の「部品」: 丸い形・ぷっくりの枠と影。字は入力欄と同じ 16 = styles.css の select)。閉じた形だけを描き直し、開いた選び方は端末のもの(iPhone の回す選び方)のまま
// (modern-web-guidance の branded-select-styling: base-select にすると端末の選び方を外すので使わない)
import { ChevronDown } from 'lucide-react'

type User = { id: number; name: string }

export function UserSelect({ users, meId, value, onChange, disabled }: { users: readonly User[]; meId: number; value: number; onChange: (id: number) => void; disabled: boolean }) {
  return (
    <div className="mb-2 grid gap-1.5">
      <label htmlFor="settings-user" className="text-label text-muted-foreground">
        誰の設定
      </label>
      <span className="relative grid">
        <select
          id="settings-user"
          name="user"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          disabled={disabled}
          className="h-11 w-full appearance-none rounded-field border-[1.5px] border-transparent bg-field pr-11 pl-4 text-foreground focus:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.id === meId ? `${u.name}(自分)` : u.name}
            </option>
          ))}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-3 right-3.5 size-5 text-primary" />
      </span>
    </div>
  )
}
