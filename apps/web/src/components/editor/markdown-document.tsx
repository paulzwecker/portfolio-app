import { isValidElement } from "react";
import { PaperFigure } from "./paper-figures";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function MarkdownDocument({ value }: { value: string }) {
  return (
    <article className="min-w-0 space-y-3 text-base leading-7 [overflow-wrap:anywhere] [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_:is(h1,h2,h3,h4,h5,h6):not(:first-child)]:mt-6 [&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:pl-6 [&_li]:my-1 [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground [&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_code]:text-sm [&_table]:w-full [&_:is(td,th)]:border [&_:is(td,th)]:p-2 [&_th]:bg-muted">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) =>
            isValidElement<{ className?: string; children?: string }>(
              children,
            ) && children.props.className === "language-portfolio" ? (
              <PaperFigure raw={String(children.props.children)} />
            ) : (
              <pre>{children}</pre>
            ),
          img: ({ alt }) => alt || null,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a
                className="text-primary underline"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            ) : (
              <>{children}</>
            ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {value}
      </Markdown>
    </article>
  );
}

// Compact, non-interactive text for headings and controls that already act as buttons.
export function MarkdownInline({ value }: { value: string }) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      allowedElements={["strong", "em", "code", "del", "br"]}
      unwrapDisallowed
    >
      {value.replaceAll("\n", " ")}
    </Markdown>
  );
}
