/** 読み上げの欄(role=status)に入れる次の文。前と同じ文は字が変わらず読まれないので、末尾を変える */
export function nextAnnouncement(prev: string, message: string): string {
  return prev === message ? `${message} ` : message
}
