import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { isNative } from './native/platform'
import { router } from './router'
import './styles/main.css'

createApp(App).use(createPinia()).use(router).mount('#app')

if (isNative()) {
  void import('./native/start').then(({ startNativeApp }) => startNativeApp(router))
}
