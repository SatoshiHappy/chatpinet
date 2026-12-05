// メモ(本文)を Markdown で描く(表 MD)。RecordView が遅れて読む(lazy)ので default で出す
import { renderMarkdown } from '../../lib/markdown'

export default function MarkdownMemo({ body }: { body: string }) {
  return <div className="markdown">{renderMarkdown(body)}</div>
}
