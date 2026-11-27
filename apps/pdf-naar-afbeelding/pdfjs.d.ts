declare module 'pdfjs-dist/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}

declare var pdfjsWorker: { WorkerMessageHandler: unknown } | undefined
