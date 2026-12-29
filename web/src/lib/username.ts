/** As the server keeps it: lower case, without spaces around or the @ people put before it. */
export const cleanUsername = (s: string) => s.trim().replace(/^@/, '').toLowerCase()

export const isUsername = (s: string) => /^[a-z0-9_]{3,20}$/.test(s)
