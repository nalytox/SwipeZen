import { nextTick } from 'vue'

// The error is next to the button, which can be off screen for whoever saved with Enter from a field.
// The focus stays where the person has it, and only goes to the button if it was lost: the button was
// disabled while it saved, and inside a dialog, the dialog takes it. Call it before the button is
// enabled again, or it would look as if it had kept the focus.
export async function showSaveError(form: HTMLElement | null): Promise<void> {
  const active = document.activeElement
  const isLost = !active || active === document.body || active.matches(':disabled, [role="dialog"]')
  await nextTick()
  if (isLost) form?.querySelector<HTMLElement>('[type="submit"]')?.focus()
  form?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
}
