"use client";
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({
  className,
  children,
  title,
  description,
  ...props
}: Omit<React.ComponentProps<typeof DialogPrimitive.Content>, "title"> & { title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#02040c]/80 backdrop-blur-sm" />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100vw-32px)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-panel-solid p-6 shadow-[0_0_60px_-10px_rgba(34,230,255,.35)]",
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title className="font-display text-lg font-bold">{title}</DialogPrimitive.Title>
        {description ? (
          <DialogPrimitive.Description className="mt-2 text-[16px] text-muted">{description}</DialogPrimitive.Description>
        ) : (
          <DialogPrimitive.Description className="sr-only">Dialog</DialogPrimitive.Description>
        )}
        <div className="mt-5">{children}</div>
        <DialogPrimitive.Close className="absolute right-4 top-4 rounded-md p-1 text-muted hover:text-text" aria-label="Close">
          <X className="size-5" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/** Confirmation modal used for every destructive or irreversible host action. */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  variant = "primary",
  onConfirm,
  children,
  disabled,
  open: controlledOpen,
  onOpenChange,
  confirmDisabled,
}: {
  trigger?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel: string;
  variant?: "primary" | "danger" | "volt" | "gold" | "success" | "violet";
  onConfirm: () => Promise<boolean | void> | boolean | void;
  children?: React.ReactNode;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  confirmDisabled?: boolean;
}) {
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      {trigger ? (
        <DialogTrigger asChild disabled={disabled}>
          {trigger}
        </DialogTrigger>
      ) : null}
      <DialogContent title={title} description={description}>
        {children}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost" disabled={busy}>
              Cancel
            </Button>
          </DialogClose>
          <Button
            variant={variant}
            disabled={busy || confirmDisabled}
            onClick={async () => {
              setBusy(true);
              try {
                const keepOpen = (await onConfirm()) === false;
                if (!keepOpen) setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Working…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
