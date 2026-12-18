export const EXTRA_TIME_ADDON_NAME = 'Tambahan Waktu Photobooth'

export function extraHoursFromAddons(addons: { qty: number; addon?: { name: string } | null }[]) {
  return addons
    .filter((item) => item.addon?.name === EXTRA_TIME_ADDON_NAME)
    .reduce((total, item) => total + item.qty, 0)
}

export function serviceHours(packageHours: number, addons: { qty: number; addon?: { name: string } | null }[]) {
  return packageHours + extraHoursFromAddons(addons)
}
