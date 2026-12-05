// ChatPinet のロゴ(見た目.md のホームのヘッダー。モック real.html の LOGO を写した)。飾りなので読み上げない(名前は隣の字が持つ)
export function Logo({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" className={className}>
      <path d="M32 12V6" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="5" r="3" fill="var(--accent)" />
      <rect x="17" y="12" width="30" height="30" rx="9" fill="var(--bg)" stroke="var(--accent)" strokeWidth="3" />
      <circle cx="26" cy="22.5" r="2.7" fill="var(--accent)" />
      <circle cx="38" cy="22.5" r="2.7" fill="var(--accent)" />
      <rect x="8" y="27" width="48" height="30" rx="5" fill="var(--accent)" />
      <rect x="26" y="34.5" width="12" height="3.5" rx="1.75" fill="var(--bg)" />
      <rect x="26" y="47.5" width="12" height="3.5" rx="1.75" fill="var(--bg)" />
      <rect x="13" y="24" width="9" height="6.5" rx="3.25" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2.5" />
      <rect x="42" y="24" width="9" height="6.5" rx="3.25" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2.5" />
    </svg>
  )
}
