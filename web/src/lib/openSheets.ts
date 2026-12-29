// The open sheets, the topmost last.
const stack: object[] = []

/** Notes a sheet as open; call the result when it closes. */
export function noteSheet(sheet: object) {
  stack.push(sheet)
  return () => void stack.splice(stack.indexOf(sheet), 1)
}

export const topSheet = () => stack.at(-1)
