/**
 * The trigger of a Dropdown that sits in a form, drawn like the text fields around it: a 48 px box
 * with the field border, the primary ring on focus and while the list is open.
 */
export function dropdownFieldClass(invalid = false): string {
  return [
    'flex h-12 w-full items-center gap-xs rounded-sm border bg-card px-sm text-left text-body-md font-normal text-text outline-none transition-[border-color,box-shadow] hover:border-text/25 focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_rgb(var(--c-primary)/0.16)] disabled:opacity-60 aria-expanded:border-primary aria-expanded:shadow-[0_0_0_3px_rgb(var(--c-primary)/0.16)]',
    invalid ? 'border-error' : 'border-border',
  ].join(' ');
}
