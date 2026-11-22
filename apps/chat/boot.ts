/*!
 * @license BSD-3-Clause
 * Tailcat browser build, embedded so this page can run from one file.
 * Copyright (c) 2020 Tailscale Inc & contributors.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 *
 * 3. Neither the name of the copyright holder nor the names of its
 *    contributors may be used to endorse or promote products derived from
 *    this software without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
import './wasm_exec.js'
import wasmGz from './main.wasm.gz'
import { decodeBase64 } from '@shared/wasm/decode'
import { toArrayBuffer } from './protocol'

export const derpMapURL = 'https://tailcat.dev/derpmap.json'

let starting: Promise<void> | null = null

export function bootTailcat(): Promise<void> {
  starting ??= start().catch((error: unknown) => {
    starting = null
    throw error
  })
  return starting
}

async function start() {
  if (typeof Go !== 'function') throw new Error('Het sleutelprogramma ontbreekt.')
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Deze browser kan het sleutelprogramma niet uitpakken.')
  }
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Het sleutelprogramma startte niet.')), 20000)
    globalThis.onTailcatReady = () => {
      clearTimeout(timer)
      resolve()
    }
  })
  const compressed = decodeBase64(wasmGz)
  const gzip = new Blob([toArrayBuffer(compressed)]).stream().pipeThrough(new DecompressionStream('gzip'))
  const bytes = await new Response(gzip).arrayBuffer()
  const go = new Go()
  const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
  const running = go.run(instance)
  void running.catch(() => undefined)
  await ready
}

export function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Onbekende fout.'
}
