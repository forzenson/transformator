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
