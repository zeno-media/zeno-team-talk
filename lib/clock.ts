/** 291.4 -> "4:51" */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Which quarter (0 to 3) is playing at `time`. */
export function quarterAt(time: number, starts: number[]) {
  let q = 0
  starts.forEach((s, i) => {
    if (time >= s - 0.05) q = i
  })
  return q
}
