/** Apparence commune à Input, Textarea et Select. */
export const controlClasses = [
  "w-full rounded-md border border-border bg-surface px-4 text-body text-dark transition-colors",
  "enabled:hover:border-primary-light enabled:active:border-primary",
  "disabled:cursor-not-allowed disabled:bg-background disabled:opacity-60",
  "aria-busy:cursor-progress",
  "aria-invalid:border-error aria-invalid:enabled:hover:border-error",
];
