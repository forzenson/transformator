/** As the server keeps it: lower case, without spaces around or the @ people put before it. */
export const cleanUsername = (s: string) => s.trim().replace(/^@/, '').toLowerCase()

export const isUsername = (s: string) => /^[a-z0-9_]{3,20}$/.test(s)

/** The link that opens "Add friend" on this person. */
export const friendLink = (username: string) => `${window.location.origin}/add/${username}`

/** The username in what someone typed or pasted: itself, or a friend link. */
export const usernameIn = (text: string) => cleanUsername(/\/add\/([^/?#\s]+)/.exec(text)?.[1] ?? text)
