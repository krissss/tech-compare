import DefaultTheme from 'vitepress/theme'
import MyLayout from './MyLayout.vue'
import CollectionGallery from './CollectionGallery.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  Layout: MyLayout,
  enhanceApp({ app }) {
    app.component('CollectionGallery', CollectionGallery)
  },
}
