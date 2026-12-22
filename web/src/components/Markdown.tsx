import ReactMarkdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import remarkGfm from 'remark-gfm'

// Raw HTML in the text is never rendered (react-markdown's default), unsafe
// link targets are dropped, images are not loaded; links open in a new tab.
// A single line break stays a line break.
const components: Components = {
  p: ({ children }) => <p className="[&:not(:first-child)]:mt-2">{children}</p>,
  strong: ({ children }) => <strong className="font-extrabold">{children}</strong>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5">{children}</ol>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5">{children}</ul>,
  li: ({ children }) => <li className="pl-0.5 [&>ol]:mt-1 [&>ul]:mt-1">{children}</li>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer noopener" className="underline">
      {children}
    </a>
  ),
  h1: ({ children }) => <p className="font-extrabold">{children}</p>,
  h2: ({ children }) => <p className="font-extrabold">{children}</p>,
  h3: ({ children }) => <p className="font-extrabold">{children}</p>,
  code: ({ children }) => <code className="rounded bg-onyx/10 px-1 text-[0.9em]">{children}</code>,
}

/** The coach's reply: Markdown with bold, lists and paragraphs. */
export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkBreaks]}
      components={components}
      disallowedElements={['img']}
      unwrapDisallowed
    >
      {text}
    </ReactMarkdown>
  )
}
