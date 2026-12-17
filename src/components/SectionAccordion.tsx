import type {ReactNode} from 'react';
import {ArrowDown, Check, ChevronDown} from 'lucide-react';

export interface SectionAccordionProps {
  id: string;
  stepNumber: number | string;
  title: string;
  summary?: string;
  completed?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  nextLabel?: string;
  onNext?: () => void;
  children: ReactNode;
}

export function scrollToAccordionSection(sectionId: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      if (!el) return;
      const prefersReduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  });
}

export function SectionAccordion({
  id,
  stepNumber,
  title,
  summary,
  completed = false,
  isOpen,
  onToggle,
  nextLabel,
  onNext,
  children,
}: SectionAccordionProps) {
  const panelId = `${id}-panel`;
  const formattedIndex =
    typeof stepNumber === 'number'
      ? String(stepNumber).padStart(2, '0')
      : stepNumber;

  return (
    <div
      id={id}
      className={`scroll-mt-24 rounded-xl border transition-colors ${
        isOpen
          ? 'border-stone-300/90 bg-white shadow-xs'
          : 'border-stone-200/90 bg-[#FAF7F0]/85 hover:border-stone-300'
      }`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 cursor-pointer"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-semibold transition-colors ${
              completed && !isOpen
                ? 'bg-emerald-700/12 text-emerald-800'
                : isOpen
                  ? 'bg-[#221F1C] text-[#F5F0E6]'
                  : 'bg-stone-200/80 text-stone-700'
            }`}
          >
            {completed && !isOpen ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              formattedIndex
            )}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-stone-950">
                {title}
              </span>
              {summary && (
                <span className="truncate text-xs text-stone-500">
                  <span aria-hidden="true" className="mr-1.5 text-stone-300">
                    ·
                  </span>
                  {summary}
                </span>
              )}
            </div>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-stone-600">
          <span className="hidden sm:inline">{isOpen ? 'Gizle' : 'Aç'}</span>
          <ChevronDown
            className={`h-4 w-4 text-stone-500 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-stone-900' : ''
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="border-t border-stone-200/80 px-4 pt-4 pb-4 space-y-4"
        >
          {children}

          {nextLabel && onNext && (
            <div className="flex justify-end border-t border-stone-100 pt-3">
              <button
                type="button"
                onClick={onNext}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold text-stone-900 hover:border-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
              >
                <span>{nextLabel}</span>
                <ArrowDown className="h-3.5 w-3.5 text-amber-800" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
