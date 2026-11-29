declare module '*.wasm' {
  const base64: string
  export default base64
}

declare module '*.wasm.gz' {
  const base64: string
  export default base64
}

declare module '*.onnx' {
  const base64: string
  export default base64
}

/* Een lettertype voor in een PDF. De app teken het scherm met de
   systeemletter; dit bestand gaat alleen mee het PDF-bestand in, omdat de
   standaardlettertypen van een PDF geen ⌘, ⇧ of pijl kennen. */
declare module '*.ttf' {
  const base64: string
  export default base64
}
