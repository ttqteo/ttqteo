import type { ReactNode } from "react";
import type { PipelineStepId } from "@/data/papers/types";
import { cn } from "@/lib/utils";

/** Pen drawings: ink in the text colour, and red for the one part that matters. */
const RED = "stroke-brand";
const PAPER = "fill-background";

const PACKAGE = "M20 0 40 10V32L20 42 0 32V10Z M0 10 20 20 40 10 M20 20V42 M10 5 30 15V21";
const CRACK = "M31 14 26 22 33 26 27 38";

/** A package, 40 by 42. The vulnerable one is cracked. */
function Package({ x, y, scale = 1, cracked }: { x: number; y: number; scale?: number; cracked?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d={PACKAGE} className={PAPER} vectorEffect="non-scaling-stroke" />
      {cracked && <path d={CRACK} className={RED} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />}
    </g>
  );
}

const DRAWINGS: Record<PipelineStepId, ReactNode> = {
  // The fix commit, with the line it adds.
  input: (
    <>
      <path d="M26 5H60L72 17V67H26Z M60 5V17H72" />
      <path d="M34 27H56 M34 35H64 M34 55H58" />
      <path d="M33 45H39 M36 42V48 M44 45H64" className={RED} strokeWidth={2.5} />
    </>
  ),
  // That line, read closely.
  plan: (
    <>
      <path d="M10 12H64 M10 24H36 M10 36H32 M10 48H36 M10 60H56" />
      <circle cx="55" cy="35" r="18" className={PAPER} />
      <path d="M68 48 84 64" strokeWidth={4} />
      <path d="M45 35H65" className={RED} strokeWidth={3} />
    </>
  ),
  // An input being written.
  implement: (
    <>
      <path d="M12 8H64V66H12Z" />
      <path d="M28 25c-5 0-5 3-5 6s0 5-4 5c4 0 4 2 4 5s0 6 5 6 M42 25c5 0 5 3 5 6s0 5 4 5c-4 0-4 2-4 5s0 6-5 6" />
      <path d="M30 36H40" className={RED} strokeWidth={2.5} />
      <path d="M55 52 58 42 80 13 88 19 66 48Z M58 42 66 48" className={PAPER} />
    </>
  ),
  // The same input goes into both versions.
  execute: (
    <>
      <Package x={4} y={28} />
      <Package x={52} y={28} />
      <path d="M24 26V8H72V26 M48 8V1 M20 21 24 27 28 21 M68 21 72 27 76 21" className={RED} strokeWidth={2} />
    </>
  ),
  // The two versions, compared.
  oracle: (
    <>
      <path d="M48 8V65 M34 66H62 M16 14H80 M16 14 5 45 M16 14 27 45 M80 14 69 45 M80 14 91 45" />
      <Package x={7} y={25} scale={0.46} cracked />
      <Package x={71} y={25} scale={0.46} />
      <path d="M3 45H29C28 54 4 54 3 45Z M67 45H93C92 54 68 54 67 45Z" className={PAPER} />
    </>
  ),
  confirmed: (
    <>
      <path d="M36 44 29 68 39 63 46 69 48 50 M60 44 67 68 57 63 50 69 48 50" />
      <circle cx="48" cy="28" r="23" className={PAPER} />
      <circle cx="48" cy="28" r="18" />
      <path d="M39 28 46 35 58 21" className={RED} strokeWidth={3} />
    </>
  ),
  // The failed input is crossed out and written again.
  reflect: (
    <>
      <path d="M22 5H74V67H22Z M31 44H64 M31 54H52" />
      <path d="M31 22H64" />
      <path d="M30 28 36 15 40 29 46 15 50 29 56 15 60 29 66 15" className={RED} strokeWidth={2} />
    </>
  ),
};

/** One step of the pipeline. Faint until the run gets there. */
export function StepDrawing({ id, inked }: { id: PipelineStepId; inked: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 96 72"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "h-[4.5rem] w-20 text-foreground md:w-24 transition-opacity duration-500 motion-reduce:transition-none",
        !inked && "opacity-25",
      )}
    >
      {DRAWINGS[id]}
    </svg>
  );
}

/** What a proof of vulnerability is: one input, two versions, one of them breaks. */
export function ProofDrawing({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label="The same input goes into two versions of a package. The version before the fix breaks, the version after the fix does not."
      viewBox="0 0 424 216"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M2 56H82L104 78V160H2Z M82 56V78H104 M16 80H62 M16 94H76 M16 134H70 M16 146H48" />
      <path d="M112 108C150 108 146 54 186 54 M178 47 187 54 178 61" className={RED} strokeWidth={2} />
      <path d="M112 108C150 108 146 162 186 162 M178 155 187 162 178 169" />
      <Package x={200} y={12} scale={2} cracked />
      <Package x={200} y={120} scale={2} />
      <g stroke="none" fill="currentColor">
        <text x="16" y="118" className="fill-brand font-mono" fontSize="14">__proto__</text>
        <text x="296" y="50" className="font-serif" fontSize="19">before the fix</text>
        <text x="296" y="71" className="fill-brand font-serif italic" fontSize="17">it breaks</text>
        <text x="296" y="158" className="font-serif" fontSize="19">after the fix</text>
        <text x="296" y="179" className="fill-muted-foreground font-serif italic" fontSize="17">it holds</text>
      </g>
    </svg>
  );
}
