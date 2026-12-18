export const EXTRA_TIME_ADDON_NAME = 'Tambah waktu'

export function extraHoursFromAddons(addons: { qty: number; addon?: { name: string; price?: number } | null }[]) {
  return addons
    .filter((item) => item.addon?.name === EXTRA_TIME_ADDON_NAME && item.addon.price === 600000)
    .reduce((total, item) => total + item.qty, 0)
}

export function serviceHours(packageHours: number, addons: { qty: number; addon?: { name: string; price?: number } | null }[]) {
  return packageHours + extraHoursFromAddons(addons)
}
