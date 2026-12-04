import { createServer, type IncomingMessage } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { expect, test } from 'vitest'

const index =
  '<!DOCTYPE html><div id="app"></div><script type="module" src="/assets/app-new.js"></script>\n'
const javascript = 'export const release = "new";\n'
const preview = index.replace('<div', '<meta property="og:image" content="/preview.png"><div')
interface Reply {
  body: string
  contentType?: string
  status?: number
  delayMs?: number
}

async function runVerification(reply: (request: IncomingMessage, count: number) => Reply) {
  const directory = mkdtempSync(join(tmpdir(), 'production-verify-'))
  const dist = join(directory, 'dist')
  const marker = join(directory, 'verified')
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), index)
  writeFileSync(join(dist, 'assets/app-new.js'), javascript)
  writeFileSync(join(dist, 'discord-preview.html'), preview)
  writeFileSync(marker, 'previous verification')
  const urls: string[] = []
  const server = createServer((request, response) => {
    urls.push(request.url!)
    const result = reply(request, urls.length)
    const send = () => {
      response.writeHead(result.status ?? 200, { 'Content-Type': result.contentType ?? 'text/html' })
      response.end(result.body)
    }
    if (result.delayMs) {
      const timer = setTimeout(send, result.delayMs)
      response.once('close', () => clearTimeout(timer))
    } else send()
  })
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address() as { port: number }
    const child = spawn(
      'bash',
      [resolve('scripts/verify-production.sh'), dist, marker],
      {
        env: {
          ...process.env,
          FRONTEND_URL: `http://127.0.0.1:${address.port}`,
          GITHUB_SHA: 'a'.repeat(40),
          NO_PROXY: '127.0.0.1,localhost',
          no_proxy: '127.0.0.1,localhost',
          FRONTEND_VERIFY_MAX_WAIT_SECONDS: '1',
          FRONTEND_VERIFY_RETRY_DELAY_SECONDS: '0',
          FRONTEND_VERIFY_REQUEST_TIMEOUT_SECONDS: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      output += String(chunk)
    })
    const timeout = setTimeout(() => child.kill('SIGTERM'), 4000)
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    }).finally(() => clearTimeout(timeout))
    return { code, output, verified: existsSync(marker), urls }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    rmSync(directory, { recursive: true, force: true })
  }
}

function current(request: IncomingMessage): Reply {
  if (request.url!.startsWith('/assets/'))
    return { body: javascript, contentType: 'application/javascript' }
  return { body: request.headers['user-agent'] === 'Discordbot' ? preview : index }
}

test('retries stale same-size HTML with fresh URLs and verifies all three files before success', async () => {
  const old = index.replace('app-new', 'app-old')
  expect(old.length).toBe(index.length)
  const result = await runVerification((request, count) =>
    count === 1 ? { body: old } : current(request),
  )
  expect(result).toMatchObject({
    code: 0,
    verified: true,
    output: expect.stringContaining('Production HTML, JavaScript and Discord preview match'),
  })
  expect(result.urls).toHaveLength(4)
  expect(result.urls[0]).not.toBe(result.urls[1])
  expect(result.output).toContain('attempt 2')
})

test('recovers from a transient HTTP failure', async () => {
  const result = await runVerification((request, count) =>
    count === 1 ? { status: 503, body: 'Unavailable' } : current(request),
  )
  expect(result).toMatchObject({
    code: 0,
    verified: true,
    output: expect.stringContaining('Production HTML, JavaScript and Discord preview match'),
  })
})

for (const failure of ['html', 'javascript', 'content-type', 'discord'] as const) {
  test(`fails closed for persistent ${failure} mismatch and removes a stale success marker`, async () => {
    const result = await runVerification((request) => {
      const response = current(request)
      if (
        failure === 'html' &&
        request.headers['user-agent'] !== 'Discordbot' &&
        !request.url!.startsWith('/assets/')
      )
        response.body = index.replace('app-new', 'app-old')
      if (request.url!.startsWith('/assets/')) {
        if (failure === 'javascript') response.body = javascript.replace('new', 'old')
        if (failure === 'content-type') response.contentType = 'text/html'
      }
      if (failure === 'discord' && request.headers['user-agent'] === 'Discordbot')
        response.body = index
      return response
    })
    expect(result.code).toBe(1)
    expect(result.verified).toBe(false)
    expect(result.output).toContain('release state remains pending')
  })
}


test('caps an unfinished HTTP request by the overall deadline and leaves no success marker', async () => {
  const result = await runVerification(() => ({ body: index, delayMs: 1500 }))
  expect(result).toMatchObject({
    code: 1,
    verified: false,
    output: expect.stringContaining('release state remains pending'),
  })
  expect(result.urls).toHaveLength(1)
})
