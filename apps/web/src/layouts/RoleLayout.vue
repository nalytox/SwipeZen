<script setup lang="ts">
import type { Role } from '@swipzen/shared/common'
import { useRoute } from 'vue-router'
import AppIcon from '../components/ui/AppIcon.vue'
import BrandMark from '../components/ui/BrandMark.vue'
import { useNav, type NavItem } from '../composables/useNav'
import LogoutButton from '../features/auth/LogoutButton.vue'

const props = defineProps<{ role: Role; areaLabel: string }>()

const route = useRoute()
const items = useNav(props.role)

// Only the screen of the entry is the "page": from the ones that hang from it, its link leads away.
function ariaCurrent({ name }: NavItem) {
  if (name === route.name) return 'page'
  return name === route.meta.navParent ? 'true' : undefined
}
</script>

<template>
  <div class="mx-auto flex min-h-dvh max-w-7xl flex-col">
    <header
      class="flex h-21 shrink-0 items-center gap-7 px-16 font-medium whitespace-nowrap max-lg:hidden xl:gap-11"
    >
      <p
        class="mr-5 flex items-center gap-2.5 font-display text-[1.375rem] font-bold tracking-[-0.02em]"
      >
        <BrandMark class="w-7.75" />
        SwipeZen
      </p>
      <nav :aria-label="`Menú de ${areaLabel}`">
        <ul class="flex gap-7 xl:gap-11">
          <li v-for="item in items" :key="item.name">
            <RouterLink
              :to="{ name: item.name }"
              :aria-current="ariaCurrent(item)"
              class="link-quiet aria-[current]:font-bold aria-[current]:text-ink"
            >
              {{ item.label }}
            </RouterLink>
          </li>
        </ul>
      </nav>
      <LogoutButton class="ml-auto" />
    </header>

    <main class="flex flex-1 flex-col px-4 pt-[env(safe-area-inset-top)] pb-menu lg:px-16 lg:pb-0">
      <RouterView />
    </main>

    <!-- Of a fixed height, and its text grows with the text size only as far as the labels fit. The
         screen it is on differs only in color, which forced colors drop: then it is underlined. -->
    <nav
      :aria-label="`Menú de ${areaLabel}`"
      class="fixed inset-x-0 bottom-0 z-30 h-menu bg-white px-[16px] pb-[calc(8px+env(safe-area-inset-bottom))] max-[22rem]:px-[8px] lg:hidden"
      :style="{ '--entries': items.length }"
    >
      <ul class="flex h-full">
        <li v-for="item in items" :key="item.name" class="min-w-[44px] flex-auto">
          <RouterLink
            :to="{ name: item.name }"
            :aria-current="ariaCurrent(item)"
            class="group flex h-full flex-col items-center justify-center gap-[5px] text-[length:min(0.71875rem,17.5vw/var(--entries))] font-medium whitespace-nowrap text-ink-muted underline-offset-2 -outline-offset-3 aria-[current]:text-ink forced-colors:aria-[current]:underline"
          >
            <AppIcon :name="item.icon" class="text-dim group-aria-[current]:text-ink" />
            {{ item.label }}
          </RouterLink>
        </li>
      </ul>
    </nav>
  </div>
</template>
