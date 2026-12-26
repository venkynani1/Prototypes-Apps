import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold tracking-wide transition-[background,box-shadow,color,transform] active:translate-y-px disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "bg-cyan text-void hover:bg-[#6ff0ff] shadow-[0_0_0_1px_rgba(34,230,255,.6),0_0_24px_-4px_rgba(34,230,255,.7)]",
        volt: "bg-volt text-void hover:bg-[#fff08a] shadow-[0_0_24px_-6px_rgba(255,225,77,.8)]",
        violet: "bg-violet text-white hover:bg-[#b98bff] shadow-[0_0_24px_-6px_rgba(164,107,255,.8)]",
        gold: "bg-gradient-to-b from-[#ffe7a3] via-gold to-[#b9822a] text-void shadow-[0_0_30px_-6px_rgba(246,196,83,.9)]",
        outline: "border border-line bg-white/[0.03] text-text hover:border-cyan/60 hover:bg-cyan/10",
        ghost: "text-muted hover:text-text hover:bg-white/5",
        danger: "bg-danger text-white hover:bg-[#ff6f88] shadow-[0_0_24px_-8px_rgba(255,77,109,.9)]",
        success: "bg-spark text-void hover:bg-[#7dffb0] shadow-[0_0_24px_-8px_rgba(57,255,136,.9)]",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        md: "h-10 px-4 text-[15px]",
        lg: "h-12 px-6 text-base",
        xl: "h-14 px-8 text-lg",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
Button.displayName = "Button";
export { buttonVariants };
