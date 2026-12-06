declare module 'mixbox' {
  const mixbox: {
    LATENT_SIZE: number
    rgbToLatent(r: number, g: number, b: number): number[]
    /** Needs a plain Array of LATENT_SIZE numbers. */
    latentToRgb(latent: number[]): [number, number, number]
  }
  export default mixbox
}
