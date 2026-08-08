import {
  AlertTriangle,
  Cat,
  CircleDot,
  Container,
  Layers,
  RotateCw,
  Scale,
} from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * Icon per activity code. Purely a scanning aid -- every row still shows the
 * event name in words, so nothing depends on recognising the glyph.
 *
 * Codes are the normalised set produced by migration 003; anything unmapped
 * falls back to a neutral dot rather than guessing at a meaning.
 */
const ICONS: Record<string, ComponentType<{ className?: string }>> = {
  CD: Cat,
  CSI: Cat,
  CST: Cat,
  CCP: RotateCw,
  CCC: RotateCw,
  EC: RotateCw,
  'Clean Cycles': RotateCw,
  'Pet Weight Recorded': Scale,
  'Litter Dispensed': Layers,
  DFILevelPercent: Container,
  DFS: Container,
  DF1: Container,
  DF2: Container,
  // Faults share one icon: the distinction that matters at a glance is
  // "something went wrong", not which fault.
  CSF: AlertTriangle,
  BR: AlertTriangle,
  PD: AlertTriangle,
  OTF: AlertTriangle,
  HPF: AlertTriangle,
  DPF: AlertTriangle,
  DHF: AlertTriangle,
  OFFLINE: AlertTriangle,
}

export const iconForAction = (code: string) => ICONS[code] ?? CircleDot
