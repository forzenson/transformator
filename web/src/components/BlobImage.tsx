import { useEffect, useRef, type ImgHTMLAttributes } from 'react'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { blob: Blob }

/** Shows a blob as an image; its object URL is revoked once the image goes. */
export function BlobImage({ blob, alt, ...rest }: Props) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={ref} alt={alt} {...rest} />
}
