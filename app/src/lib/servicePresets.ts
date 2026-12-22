// Each label is also the exact name of the service's own QuickBooks item, which is
// how an invoice line finds it. Rename one and you must rename the other.
export interface ServicePreset {
  label: string
  amount: number
  qboItemId: string
}

export const SERVICE_PRESETS: ServicePreset[] = [
  { label: 'Offseason Service & Winterization', amount: 500, qboItemId: '905' },
  { label: 'Offseason Service & Winterization (50% off deal)', amount: 250, qboItemId: '906' },
]
