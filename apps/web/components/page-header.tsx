import type { ReactNode } from "react";

/** One header grammar for every room: title, one line that says what it is for, actions on the right,
 *  and the method behind a «Cómo funciona» disclosure instead of a paragraph nobody reads twice. */
export function PageHeader({ title, summary, eyebrow, actions, info, meta, testId }: {
  title: ReactNode;
  summary?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  info?: ReactNode;
  meta?: ReactNode;
  testId?: string;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-line pb-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 grow basis-[30rem]">
          {eyebrow ? <div className="mb-1 text-[12.5px] text-ink-2">{eyebrow}</div> : null}
          <h1 data-testid={testId}>{title}</h1>
          {summary ? <div className="mt-1.5 max-w-[72ch] text-[14px] leading-relaxed text-ink-2">{summary}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {meta || info ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-ink-2">
          {meta}
          {info ? (
            <details className="group w-full text-[12.5px] [&[open]]:w-full">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-ink-2 select-none hover:text-ink [&::-webkit-details-marker]:hidden">
                <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 transition-transform group-open:rotate-90"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                Cómo funciona
              </summary>
              <div className="mt-2 max-w-[80ch] border-l-2 border-line pl-3 leading-relaxed">{info}</div>
            </details>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}

/** Secondary action that navigates: same geometry as an outline button. */
export const linkButton = "inline-flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:bg-surface-2 [&_svg]:size-4 [&_svg]:text-ink-2";
