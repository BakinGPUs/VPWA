import { boot } from 'quasar/wrappers'
import { watch } from 'vue'
import { useAuthStore } from 'src/stores/auth'

// prepojenie autentifikacie s routerom (kontrola prihlasenia a presmerovania)
export default boot(({ router, store }) => {
  const auth = useAuthStore(store)

  watch(
    () => auth.isAuthenticated,
    (isAuthenticated, wasAuthenticated) => {
      if (wasAuthenticated && !isAuthenticated && router.currentRoute.value.path !== '/login') {
        router.push('/login')
      }
    }
  )

  router.beforeEach(async (to) => {
    if (!auth.isAuthenticated) {
      await auth.restoreSession()
    }
    if (to.path !== '/login' && !auth.isAuthenticated) {
      return '/login'
    }
    if (to.path === '/login' && auth.isAuthenticated) {
      return '/'
    }
  })
})
