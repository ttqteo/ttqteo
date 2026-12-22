"use client";

import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Logo, NavMenu } from "./navbar";
import { DialogTitle } from "./ui/dialog";

/**
 * The phone menu. It is a client component because Radix's `asChild` needs a
 * real element: one passed from a server component can arrive as a lazy
 * reference, and Radix then draws nothing, so the button went missing in dev.
 */
export function SheetLeftbar() {
  return (
    <Sheet>
      <SheetTrigger asChild>
        {/* The word itself, in mono like the bar's links, and as tall as a
            finger: sized to its label, not to a fixed icon box (a 36x36 box
            let the label overflow onto the theme toggle). */}
        <button
          type="button"
          className="flex min-h-11 items-center px-2 font-mono text-xs text-muted-foreground transition-colors hover:text-brand md:hidden"
        >
          <span>menu</span>
        </button>
      </SheetTrigger>
      <SheetContent className="flex flex-col gap-4 px-0 w-full " side="left">
        <DialogTitle className="sr-only">menu</DialogTitle>
        {/* The padding sits on the header, not on the close wrapper: the
            wrapper hands its classes to the disc itself. */}
        <SheetHeader className="px-5">
          <SheetClose asChild>
            <Logo />
          </SheetClose>
        </SheetHeader>
        <div className="flex flex-col gap-4 overflow-y-auto">
          <nav
            aria-label="Menu"
            className="flex flex-col items-center justify-center h-[85vh] gap-8 mt-3 mx-2 px-5"
          >
            <NavMenu isSheet />
          </nav>
        </div>
      </SheetContent>
    </Sheet>
  );
}
