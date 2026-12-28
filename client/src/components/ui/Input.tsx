import React, { useId, useState } from "react";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { cn } from "../../lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", leftIcon, rightSlot, invalid, ...props }, ref) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";
    const resolvedType = isPassword ? (showPassword ? "text" : "password") : type;

    if (!leftIcon && !rightSlot && !isPassword) {
      return (
        <input
          ref={ref}
          type={resolvedType}
          aria-invalid={invalid || undefined}
          className={cn(
            "w-full h-10 rounded-md border bg-surface px-3 text-sm text-fg placeholder:text-fg-muted/75 transition-colors duration-fast focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed",
            invalid ? "border-danger focus:border-danger focus:ring-danger/20" : "border-border-strong",
            className
          )}
          {...props}
        />
      );
    }

    return (
      <div className="relative w-full">
        {leftIcon && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-muted flex items-center"
          >
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          type={resolvedType}
          aria-invalid={invalid || undefined}
          className={cn(
            "w-full h-10 rounded-md border bg-surface px-3 text-sm text-fg placeholder:text-fg-muted/75 transition-colors duration-fast focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed",
            leftIcon && "pl-10",
            (isPassword || rightSlot) && "pr-11",
            invalid ? "border-danger focus:border-danger focus:ring-danger/20" : "border-border-strong",
            className
          )}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-sm bg-transparent border-0 text-fg-muted hover:bg-surface-muted hover:text-fg p-0"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
        {!isPassword && rightSlot && (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
            {rightSlot}
          </span>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, invalid, children, ...props }, ref) => (
    <div className="relative w-full">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "w-full h-10 appearance-none rounded-md border bg-surface pl-3 pr-9 text-sm text-fg transition-colors duration-fast focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed",
          invalid ? "border-danger focus:border-danger focus:ring-danger/20" : "border-border-strong",
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-muted"
      />
    </div>
  )
);
Select.displayName = "Select";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "w-full min-h-[84px] rounded-md border bg-surface px-3 py-2 text-sm text-fg placeholder:text-fg-muted/75 transition-colors duration-fast focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60",
        invalid ? "border-danger focus:border-danger focus:ring-danger/20" : "border-border-strong",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children:
    | React.ReactNode
    | ((fieldProps: { id: string; describedBy?: string; invalid: boolean }) => React.ReactNode);
}

export function FormField({
  label,
  htmlFor,
  required,
  hint,
  error,
  className,
  children,
}: FormFieldProps) {
  const autoId = useId();
  const id = htmlFor || autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-error` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-fg-secondary flex items-center gap-1">
        <span>{label}</span>
        {required && (
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        )}
      </label>
      {typeof children === "function"
        ? children({ id, describedBy, invalid: Boolean(error) })
        : children}
      {error ? (
        <p id={errId} role="alert" className="m-0 text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="m-0 text-xs text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
