// ViewPager2 can skip straight to three pages before a distant target.
// Keep both endpoints and the final approach available until native settlement.
export function weekJumpPages(from: number, to: number, reducedMotion: boolean): number[] {
  if (reducedMotion || from === to) return []
  const pages = [from]
  const direction = Math.sign(from - to)
  for (let offset = 0; offset < Math.min(4, Math.abs(from - to)); offset++)
    pages.push(to + offset * direction)
  return pages
}
