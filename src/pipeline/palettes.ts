export interface Paint {
  name: string
  hex: string
}

/** A typical 24-color student acrylic set. Hex values are approximations of the paint. */
export const DEFAULT_PALETTE: Paint[] = [
  { name: 'Titanium White', hex: '#f4f4f0' },
  { name: 'Ivory Black', hex: '#1e1e1e' },
  { name: "Payne's Grey", hex: '#3c4752' },
  { name: 'Lemon Yellow', hex: '#f7e33a' },
  { name: 'Primary Yellow', hex: '#f5c400' },
  { name: 'Yellow Ochre', hex: '#c99a2e' },
  { name: 'Orange', hex: '#f07a1a' },
  { name: 'Vermilion', hex: '#e2421f' },
  { name: 'Cadmium Red', hex: '#c8202a' },
  { name: 'Crimson', hex: '#a3122e' },
  { name: 'Magenta', hex: '#c2297a' },
  { name: 'Violet', hex: '#5b2a86' },
  { name: 'Ultramarine Blue', hex: '#283c9c' },
  { name: 'Cobalt Blue', hex: '#1f5bb0' },
  { name: 'Cerulean Blue', hex: '#2a86c8' },
  { name: 'Prussian Blue', hex: '#1b2f4a' },
  { name: 'Turquoise', hex: '#1fa3a0' },
  { name: 'Viridian', hex: '#1c6b53' },
  { name: 'Sap Green', hex: '#4f7a28' },
  { name: 'Yellow Green', hex: '#8dc63f' },
  { name: 'Raw Sienna', hex: '#b5752b' },
  { name: 'Burnt Sienna', hex: '#8a3b1c' },
  { name: 'Raw Umber', hex: '#6b5435' },
  { name: 'Burnt Umber', hex: '#4e3020' },
]

export const MAX_COLORS = 24
