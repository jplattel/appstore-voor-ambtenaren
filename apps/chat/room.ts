import type { Notice } from '@shared/_components'
import { decodeBase64 } from '@shared/wasm/decode'
import { bootTailcat, derpMapURL, errorText } from './boot'
import {
  cleanName,
  cleanText,
  displayName,
  encodeBase64,
  fileNameOf,
  maxFile,
  maxText,
  parseAddr,
  parseIncoming,
  toArrayBuffer,
  type ChatLine,
  type FilePacket,
  type Packet,
  type TextPacket,
} from './protocol'

export type { ChatLine }

type RoomEvents = {
  onNotice: (notice: Notice) => void
  onAddress: (addr: string) => void
  onLines: (lines: ChatLine[]) => void
  onPeer: (addr: string) => void
  onBusy: (busy: boolean) => void
  onOpening: (opening: boolean) => void
  onKey: (privateKeyJSON: string) => void
}

export class Room {
  private listener: TailcatListener | null = null
  private myAddr = ''
  private keyJSON = ''
  private peerAddr = ''
  private known = new Map<string, string>()
  private lines: ChatLine[] = []
  private seen: string[] = []
  private seenSet = new Set<string>()
  private tail: Promise<void> = Promise.resolve()
  private jobs = 0
  private closed = false
  private booted: Promise<void> | null = null
  private speaker = ''

  constructor(private events: RoomEvents) {}

  setName(name: string) {
    this.speaker = cleanName(name)
  }

  savedKey(): string {
    return this.keyJSON
  }

  prepare(): Promise<void> {
    if (!this.booted) {
      this.booted = this.boot().catch((error: unknown) => {
        this.booted = null
        throw error
      })
    }
    return this.booted
  }

  open(privateKey: string, invite: string | null): Promise<void> {
    return this.enqueue(async () => {
      if (this.closed) return
      this.begin()
      try {
        await this.prepare()
        if (this.closed) return
        if (!this.listener) await this.listen(privateKey)
        if (invite) await this.greet(invite)
      } catch (error) {
        this.events.onNotice({ kind: 'error', text: `Sleutel maken mislukt. ${errorText(error)}` })
      } finally {
        this.end()
      }
    })
  }

  setPeer(raw: string): string | null {
    const addr = parseAddr(raw)
    if (!addr) return 'Dit is geen sleutel. Een sleutel begint met tc.'
    if (this.myAddr && addr === this.myAddr) return 'Dit is je eigen sleutel. Plak de sleutel van de ander.'
    this.peerAddr = addr
    this.events.onPeer(addr)
    return null
  }

  sendText(text: string, name: string): Promise<boolean> {
    let ok = false
    return this.enqueue(async () => {
      ok = await this.dispatchText(text, name)
    }).then(() => ok)
  }

  sendFile(file: File, name: string): Promise<void> {
    return this.enqueue(() => this.dispatchFile(file, name))
  }

  close() {
    this.closed = true
    this.listener?.close()
    this.listener = null
  }

  private async boot() {
    this.events.onNotice({ kind: 'info', text: 'Het sleutelprogramma wordt geladen.' })
    await bootTailcat()
  }

  private async listen(privateKey: string) {
    try {
      await this.startListener(privateKey)
    } catch (error) {
      if (!privateKey || !errorText(error).includes('parsing privateKey')) throw error
      await this.startListener('')
      this.events.onNotice({
        kind: 'warning',
        text: 'De bewaarde sleutel werkte niet. Er is een nieuwe gemaakt. Deel die opnieuw.',
      })
    }
  }

  private async startListener(privateKey: string) {
    this.events.onNotice({ kind: 'info', text: 'Sleutel aanmelden… dit kan een halve minuut duren.' })
    const listener = await tailcatListen({
      derpMapURL,
      privateKey,
      verbose: false,
      onConnection: (conn) => {
        void this.receive(conn)
      },
    })
    if (this.closed) {
      listener.close()
      return
    }
    this.listener = listener
    this.myAddr = listener.addr
    this.keyJSON = listener.privateKeyJSON
    this.events.onAddress(listener.addr)
    this.events.onNotice({
      kind: 'success',
      text: 'Sleutel gemaakt. Deel die. De ander zet de sleutel, of plakt #invite= en de sleutel achter het eigen bestand.',
    })
    this.events.onKey(listener.privateKeyJSON)
  }

  private async greet(invite: string) {
    const error = this.setPeer(invite)
    if (error) {
      this.events.onNotice({ kind: 'error', text: error })
      return
    }
    if (!this.myAddr) return
    this.events.onNotice({ kind: 'info', text: 'Uitnodiging beantwoorden…' })
    try {
      await this.writePacket(invite, { v: 1, type: 'hello', replyTo: this.myAddr, name: this.speaker })
      this.events.onNotice({ kind: 'success', text: 'Uitnodiging beantwoord. Je kunt nu chatten.' })
    } catch (error) {
      this.events.onNotice({
        kind: 'warning',
        text: `De sleutel is gezet, maar het hallo kwam niet aan. ${errorText(error)}`,
      })
    }
  }

  private async dispatchText(text: string, name: string): Promise<boolean> {
    this.events.onBusy(true)
    try {
      await this.prepare()
      const body = cleanText(text)
      if (!body) return false
      if (body.length > maxText) {
        this.events.onNotice({ kind: 'error', text: 'Het bericht is te lang.' })
        return false
      }
      const packet: TextPacket = {
        v: 1,
        type: 'text',
        id: localId(),
        text: body,
        name: cleanName(name),
        ...(this.myAddr ? { replyTo: this.myAddr } : {}),
      }
      const sent = await this.deliver(packet)
      if (!sent) return false
      this.push({
        id: packet.id,
        kind: 'you',
        name: packet.name || 'Jij',
        text: body,
      })
      return true
    } catch (error) {
      this.events.onNotice({ kind: 'error', text: `Versturen mislukt. ${errorText(error)}` })
      return false
    } finally {
      this.events.onBusy(false)
    }
  }

  private async dispatchFile(file: File, name: string) {
    this.events.onBusy(true)
    try {
      await this.prepare()
      if (file.size > maxFile) {
        this.events.onNotice({ kind: 'error', text: 'Het bestand is te groot. Het maximum is 1,5 MB.' })
        return
      }
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes.byteLength > maxFile) {
        this.events.onNotice({ kind: 'error', text: 'Het bestand is te groot. Het maximum is 1,5 MB.' })
        return
      }
      const packet: FilePacket = {
        v: 1,
        type: 'file',
        id: localId(),
        fileName: fileNameOf(file.name),
        mime: file.type || 'application/octet-stream',
        data: encodeBase64(bytes),
        name: cleanName(name),
        ...(this.myAddr ? { replyTo: this.myAddr } : {}),
      }
      const sent = await this.deliver(packet)
      if (!sent) return
      this.push({
        id: packet.id,
        kind: 'you',
        name: packet.name || 'Jij',
        text: packet.fileName,
        file: { name: packet.fileName, blob: new Blob([toArrayBuffer(bytes)], { type: packet.mime }) },
      })
    } catch (error) {
      this.events.onNotice({ kind: 'error', text: `Versturen mislukt. ${errorText(error)}` })
    } finally {
      this.events.onBusy(false)
    }
  }

  private async deliver(packet: TextPacket | FilePacket): Promise<boolean> {
    const targets = this.targets()
    if (targets.length === 0) {
      this.events.onNotice({ kind: 'error', text: 'Zet eerst de sleutel van de ander.' })
      return false
    }
    this.note(packet.id)
    this.events.onNotice({ kind: 'info', text: 'Verbinden… dit kan een minuut duren.' })
    let failed = 0
    let reason = ''
    for (const addr of targets) {
      try {
        await this.writePacket(addr, packet)
      } catch (error) {
        failed += 1
        reason = errorText(error)
      }
    }
    if (failed === targets.length) {
      this.events.onNotice({ kind: 'error', text: `Versturen mislukt. ${reason}` })
      return false
    }
    if (failed > 0) {
      this.events.onNotice({ kind: 'warning', text: 'Niet iedereen kreeg het bericht.' })
      return true
    }
    this.events.onNotice({
      kind: 'success',
      text: this.myAddr ? 'Verstuurd.' : 'Verstuurd. Zonder eigen sleutel kan de ander niet terugschrijven.',
    })
    return true
  }

  private async receive(conn: TailcatConn) {
    try {
      const bytes = await readAll(conn)
      conn.close()
      if (this.closed) return
      const incoming = parseIncoming(bytes)
      if (!incoming) {
        this.events.onNotice({ kind: 'warning', text: 'Er kwam een bericht binnen dat deze chat niet kan lezen.' })
        return
      }
      if (incoming.type === 'plain') {
        this.push({ id: localId(), kind: 'them', name: 'Iemand', text: incoming.text })
        return
      }
      this.handle(incoming)
    } catch (error) {
      conn.close()
      if (!this.closed) {
        this.events.onNotice({ kind: 'error', text: `Ontvangen mislukt. ${errorText(error)}` })
      }
    }
  }

  private handle(packet: Packet) {
    if (packet.type !== 'hello' && !this.note(packet.id)) return
    const relay = packet.type !== 'hello' && packet.relay === true
    const replyTo = relay ? undefined : packet.replyTo
    const added = this.remember(replyTo, packet.name)
    if (packet.type === 'hello') {
      if (added) {
        this.push({
          id: localId(),
          kind: 'system',
          name: '',
          text: `${displayName(packet.name)} kan nu terugschrijven.`,
        })
      }
      return
    }
    if (packet.type === 'text') {
      this.push({ id: packet.id, kind: 'them', name: displayName(packet.name), text: packet.text })
    } else {
      let blob: Blob
      try {
        const bytes = decodeBase64(packet.data)
        if (bytes.byteLength > maxFile) throw new Error('te groot')
        blob = new Blob([toArrayBuffer(bytes)], { type: packet.mime })
      } catch {
        this.events.onNotice({ kind: 'error', text: 'Het bestand in het bericht is beschadigd.' })
        return
      }
      this.push({
        id: packet.id,
        kind: 'them',
        name: displayName(packet.name),
        text: packet.fileName,
        file: { name: packet.fileName, blob },
      })
    }
    if (!relay) void this.relay(packet, replyTo)
  }

  private async relay(packet: TextPacket | FilePacket, from: string | undefined) {
    const targets = this.targets().filter((addr) => addr !== from)
    if (targets.length === 0) return
    const relayed: TextPacket | FilePacket = { ...packet, relay: true, replyTo: undefined }
    for (const addr of targets) {
      try {
        await this.writePacket(addr, relayed)
      } catch {
        this.events.onNotice({ kind: 'warning', text: 'Niet iedereen kreeg het bericht.' })
        return
      }
    }
  }

  private async writePacket(addr: string, packet: Packet) {
    const conn = await tailcatDial({ addr, derpMapURL, verbose: false })
    try {
      await writeAll(conn, new TextEncoder().encode(JSON.stringify(packet)))
      await conn.closeWrite()
      while ((await conn.read()) !== null) {
        // The peer's close is the delivery receipt.
      }
    } finally {
      conn.close()
    }
  }

  private targets(): string[] {
    const found = new Set<string>()
    if (this.peerAddr) found.add(this.peerAddr)
    for (const addr of this.known.keys()) found.add(addr)
    if (this.myAddr) found.delete(this.myAddr)
    return [...found]
  }

  private remember(addr: string | undefined, name: string): boolean {
    if (!addr || addr === this.myAddr) return false
    const label = displayName(name)
    const previous = this.known.get(addr)
    this.known.set(addr, label)
    return previous === undefined
  }

  private note(id: string): boolean {
    if (this.seenSet.has(id)) return false
    this.seen.push(id)
    this.seenSet.add(id)
    if (this.seen.length > 400) {
      const old = this.seen.shift()
      if (old) this.seenSet.delete(old)
    }
    return true
  }

  private push(line: ChatLine) {
    this.lines = [...this.lines, line].slice(-200)
    this.events.onLines(this.lines)
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.tail.then(task, task)
    this.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private begin() {
    this.jobs += 1
    if (this.jobs === 1) this.events.onOpening(true)
  }

  private end() {
    this.jobs -= 1
    if (this.jobs <= 0) {
      this.jobs = 0
      this.events.onOpening(false)
    }
  }
}

function localId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function readAll(conn: TailcatConn): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const chunk = await conn.read()
    if (chunk === null) break
    size += chunk.byteLength
    if (size > 3_000_000) throw new Error('Het bericht is te groot.')
    chunks.push(new Uint8Array(chunk))
  }
  const all = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    all.set(chunk, offset)
    offset += chunk.byteLength
  }
  return all
}

async function writeAll(conn: TailcatConn, bytes: Uint8Array) {
  const chunkSize = 64 * 1024
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    await conn.write(bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)))
  }
}
