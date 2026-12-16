import assert from 'node:assert/strict'
import { openKey, passwordIsStrong, sealKey } from '../apps/verberg-gegevens/keyfile.ts'

let checks = 0

async function test(name, run) {
  checks += 1
  try {
    await run()
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

const snapshot = {
  forward: [
    ['Jan Jansen', '[NAAM_1]'],
    ['123456789', '[NUMMER_1]'],
  ],
  reverse: [
    ['[NAAM_1]', 'Jan Jansen'],
    ['[NUMMER_1]', '123456789'],
  ],
  counters: [
    ['NAAM', 1],
    ['NUMMER', 1],
  ],
}

function bytesToBase64(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(text) {
  const binary = atob(text)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function legacyFile(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(snapshot))),
  )
  return JSON.stringify({
    kind: 'verberg-gegevens-sleutel',
    version: 1,
    kdf: 'PBKDF2-SHA-256',
    iterations: 310_000,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(data),
  })
}

await test('password needs 10 characters, a number and a non-alphanumeric character', () => {
  assert.equal(passwordIsStrong('Kort1!abc'), false) // 9 tekens
  assert.equal(passwordIsStrong('LangWachtwoord!'), false) // geen cijfer
  assert.equal(passwordIsStrong('LangWachtwoord1'), false) // geen leesteken
  assert.equal(passwordIsStrong('LangWachtwoord1!'), true)
  assert.equal(passwordIsStrong('Lang Wachtwoord 1'), true)
})

await test('sealKey refuses weak passwords', async () => {
  for (const weak of ['Kort1!abc', 'LangWachtwoord!', 'LangWachtwoord1', 'abcdefghij']) {
    await assert.rejects(sealKey(snapshot, weak), /10 tekens/, weak)
  }
})

await test('sealKey writes the new KDF and opens again with the right password', async () => {
  const blob = await sealKey(snapshot, 'SterkWachtwoord1!')
  const text = await blob.text()
  const sealed = JSON.parse(text)
  assert.equal(sealed.kind, 'verberg-gegevens-sleutel')
  assert.equal(sealed.version, 2)
  assert.equal(sealed.kdf, 'PBKDF2-SHA-512')
  assert.equal(sealed.iterations, 310_000)
  assert.equal(base64ToBytes(sealed.salt).length, 32)
  assert.equal(base64ToBytes(sealed.iv).length, 12)
  assert.equal(text.includes('SterkWachtwoord1!'), false)

  const file = new File([text], 'verberg-gegevens-sleutel.json', { type: 'application/json' })
  assert.deepEqual(await openKey(file, 'SterkWachtwoord1!'), snapshot)
  await assert.rejects(openKey(file, 'SterkWachtwoord1?'), /wachtwoord klopt niet/i)
  await assert.rejects(openKey(file, 'Sterk1!'), /10 tekens/i)
})

await test('tampering with the sealed file is rejected', async () => {
  const text = await (await sealKey(snapshot, 'SterkWachtwoord1!')).text()
  const fileWith = (value) => new File([JSON.stringify(value)], 'sleutel.json', { type: 'application/json' })

  const changedData = JSON.parse(text)
  changedData.data = bytesToBase64(Uint8Array.from(base64ToBytes(changedData.data), (byte) => byte ^ 1))
  await assert.rejects(openKey(fileWith(changedData), 'SterkWachtwoord1!'))

  const changedHeader = JSON.parse(text)
  changedHeader.kdf = 'PBKDF2-SHA-256'
  await assert.rejects(openKey(fileWith(changedHeader), 'SterkWachtwoord1!'))

  const changedIterations = JSON.parse(text)
  changedIterations.iterations = 1
  await assert.rejects(openKey(fileWith(changedIterations), 'SterkWachtwoord1!'))
})

await test('old version 1 key files still open with their old passwords', async () => {
  const text = await legacyFile('oudwachtwoord')
  const file = new File([text], 'oud-sleutel.json', { type: 'application/json' })
  assert.deepEqual(await openKey(file, 'oudwachtwoord'), snapshot)
  await assert.rejects(openKey(file, 'anderwachtwoord'), /wachtwoord klopt niet/i)
})

console.log(`verberg keyfile tests: ${checks} passed`)
