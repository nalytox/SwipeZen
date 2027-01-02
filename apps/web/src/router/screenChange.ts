import { nextTick } from 'vue'
import { START_LOCATION, type Router } from 'vue-router'

const APP_NAME = 'SwipeZen'

// What a browser does when it loads a page: a new title, and the reading starts at the top.
export function announceScreens(router: Router): void {
  router.afterEach(async (to, from, failure) => {
    if (failure) return
    const title = to.meta.title ?? to.meta.nav?.label
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME

    if (from === START_LOCATION || to.path === from.path) return
    const previous = document.querySelector('h1')
    await nextTick()
    const heading = document.querySelector('h1')
    // With the same heading it is the same screen at another address, like an offer just created.
    if (!heading || heading === previous) return
    // The screen may have put the focus somewhere better, and a link of the menu keeps it.
    if (document.activeElement && document.activeElement !== document.body) return
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
    // It is not something to press, and after a key the browser would draw an outline. Only this
    // time: later the screen may bring the focus here, and then it has to show.
    heading.style.outlineStyle = 'none'
    heading.addEventListener('blur', () => heading.style.removeProperty('outline-style'), {
      once: true,
    })
    // The scroll belongs to scrollBehavior.
    heading.focus({ preventScroll: true })
  })
}
