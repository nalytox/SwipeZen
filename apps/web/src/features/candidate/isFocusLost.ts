// A button loses the focus when it is disabled. If the person moved it meanwhile, it stays there.
export function isFocusLost(): boolean {
  const active = document.activeElement
  return !active || active === document.body || active.matches(':disabled')
}
