export interface ServicePreset {
  label: string
  amount: number
}

export const SERVICE_PRESETS: ServicePreset[] = [
  { label: 'Offseason Service & Winterization', amount: 500 },
  { label: 'Offseason Service & Winterization (50% off deal)', amount: 250 },
]
