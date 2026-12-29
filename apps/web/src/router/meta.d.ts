import type { Role } from '@swipzen/shared/common'
import type { IconName } from '../components/ui/icons'

export {}

declare module 'vue-router' {
  interface RouteMeta {
    role?: Role
    // For the document. A screen of the menu uses the label of its entry.
    title?: string
    nav?: { label: string; icon: IconName; order: number }
    // Name of the menu entry that stays on in a screen that has none of its own.
    navParent?: string
    guestOnly?: boolean
  }
}
