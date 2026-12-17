/** Side of the square picture the app uploads. */
export const AVATAR_SIDE = 256

/**
 * squareJpeg crops the middle square of an image file and scales it to
 * AVATAR_SIDE, as a JPEG small enough for the server (512 KB).
 */
export async function squareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_SIDE
    canvas.height = AVATAR_SIDE
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot resize pictures.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, AVATAR_SIDE, AVATAR_SIDE)
    ctx.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_SIDE,
      AVATAR_SIDE,
    )
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('Could not read this picture.')
    return blob
  } finally {
    bitmap.close()
  }
}

/** Longest side of a proof photo the app uploads. */
export const PROOF_SIDE = 1280

/** scaledJpeg shrinks an image file to PROOF_SIDE on its longest side, as a JPEG under 1 MB. */
export async function scaledJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, PROOF_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot resize pictures.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.85, 0.7, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob && blob.size <= 1024 * 1024) return blob
    }
    throw new Error('This picture is too large.')
  } finally {
    bitmap.close()
  }
}
