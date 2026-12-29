// Shared by AppInput, AppSelect and AppTextarea, so that fields side by side always line up. The
// sides stay in px: with a large text the words need that room more than the air does.
const FIELD =
  'min-h-17 min-w-0 bg-lilac-50 pt-3.5 pr-[18px] pb-2.5 pl-[24px] focus-within:outline-[2.5px] focus-within:-outline-offset-[2.5px] focus-within:outline-ink'

export function fieldClasses(error: string | undefined): string {
  return `${FIELD} ${error ? 'border-b-[2.5px] border-danger' : 'border-b-[1.5px] border-dim'}`
}

export function labelClasses(error: string | undefined): string {
  return `mb-px block text-xs ${error ? 'text-danger' : 'text-ink-muted'}`
}

export const CONTROL =
  'block bg-transparent text-field font-medium text-ink outline-none disabled:cursor-not-allowed disabled:opacity-60'

// Spreads the control to the edges of its field without moving the text.
export const COVER = '-ml-[24px] w-[calc(100%+42px)] pl-[24px]'

// And above and below too, so a finger opens the calendar from anywhere in the field. Not in a
// textarea, whose text would scroll over the label and the hint.
export const COVER_LABEL = '-mt-7.5 pt-7.5 -mb-2.5 pb-2.5'
