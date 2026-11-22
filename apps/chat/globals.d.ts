declare module './wasm_exec.js'

declare global {
  interface GoRuntime {
    importObject: WebAssembly.Imports
    run(instance: WebAssembly.Instance): Promise<void>
  }

  interface TailcatConn {
    port: number
    read: () => Promise<Uint8Array | null>
    write: (chunk: Uint8Array) => Promise<void>
    closeWrite: () => Promise<void>
    close: () => void
  }

  interface TailcatListener {
    addr: string
    privateKeyJSON: string
    close: () => void
  }

  interface ListenOptions {
    derpMapURL: string
    privateKey?: string
    verbose?: boolean
    onConnection: (conn: TailcatConn) => void
  }

  interface DialOptions {
    addr: string
    derpMapURL?: string
    privateKey?: string
    port?: number
    verbose?: boolean
  }

  var Go: new () => GoRuntime
  var onTailcatReady: (() => void) | undefined
  var tailcatListen: (options: ListenOptions) => Promise<TailcatListener>
  var tailcatDial: (options: DialOptions) => Promise<TailcatConn>
}

export {}
