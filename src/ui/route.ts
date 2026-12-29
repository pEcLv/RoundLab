export const currentRoute = (): string => location.hash.replace(/^#\/?/, '')
export const goTo = (route: string): void => {
  location.hash = `/${route}`
}
