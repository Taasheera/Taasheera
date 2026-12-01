import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { afterEach, test } from 'node:test'
import { dom } from './dom-setup.mjs'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'

// Vite turns image imports into URLs; the shared test loader only stubs CSS.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.svg')) return { format: 'module', source: `export default ${JSON.stringify(url)}`, shortCircuit: true }
    return nextLoad(url, context)
  },
})

// Render the real route table in jsdom, plus one page that crashes on purpose.
const { routes } = await import('../src/routes.tsx')
const { apiFetch } = await import('../src/api.ts')
function Crash() { throw new Error('boom') }
routes[0].children[0].children.unshift({ path: 'crash', element: createElement(Crash) })

for (const name of ['Node', 'Element', 'HTMLAnchorElement', 'MutationObserver', 'getComputedStyle']) {
  globalThis[name] ??= dom.window[name]
}
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
window.scrollTo = () => {}

let root
let container
async function render(path) {
  container = document.createElement('div')
  document.body.append(container)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  root = createRoot(container)
  await act(async () => root.render(createElement(RouterProvider, { router })))
  return router
}
const settle = () => act(() => new Promise(resolve => setTimeout(resolve, 20)))
const click = el => act(async () => el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

test('homepage explains the service and links every call to action to sign-up', async () => {
  await render('/')
  assert.match(container.querySelector('h1').textContent, /Prepare your visa application with AI/)
  for (const id of ['how-it-works', 'documents', 'destinations', 'privacy']) {
    assert.ok(container.querySelector(`#${id}`), `missing #${id}`)
  }
  const ctas = [...container.querySelectorAll('a')].filter(a => a.textContent.trim() === 'Get started')
  assert.equal(ctas.length, 3)
  for (const cta of ctas) assert.equal(cta.getAttribute('href'), '/sign-in#create-account')
  assert.equal(document.title, 'Taasheera | Your AI visa agent')
})

test('Get started opens the merged account page through the site router', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  window.history.replaceState(null, '', '/sign-in#create-account')
  await render('/sign-in#create-account')
  await settle()
  assert.equal(container.querySelector('h1')?.textContent, 'Create account')
  assert.equal(container.querySelector('form input[name="email"]')?.type, 'email')
  window.history.replaceState(null, '', '/')
})

test('every Get started button loads the account page as a new document', async () => {
  // Inside the router, /sign-in would read the #hash before the URL changed and open sign-in instead.
  const router = await render('/')
  await click(container.querySelector('.menu-button'))
  const ctas = [...container.querySelectorAll('a')].filter(a => a.textContent.trim() === 'Get started')
  assert.equal(ctas.length, 4, 'header, mobile menu, hero and final call to action')
  const handledByRouter = []
  // Runs after React Router's handler; cancelling here stops jsdom from attempting the page load.
  const recordAndCancel = event => { handledByRouter.push(event.defaultPrevented); event.preventDefault() }
  window.addEventListener('click', recordAndCancel)
  try {
    for (const cta of ctas) await click(cta)
  } finally {
    window.removeEventListener('click', recordAndCancel)
  }
  assert.deepEqual(handledByRouter, [false, false, false, false])
  assert.equal(router.state.location.pathname, '/')
})

test('signed-in travelers get an account menu with Account settings, FAQ and Log out instead of Log in and Get started', async (t) => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url)
    if (url === '/auth/refresh') return Response.json({ access_token: 'test-access-token' })
    if (url === '/auth/me') return Response.json({ id: 1, name: 'Anna', email: 'anna@example.com' })
    return new Response(null, { status: 204 }) // logout and activity events
  })
  const router = await render('/faq')
  await settle()
  const header = container.querySelector('.nav-right')
  assert.equal(container.querySelector('.section-nav a[href="/account"]')?.textContent, 'Account')
  // The bar keeps only the theme button and the avatar; there is no hamburger or Get started.
  assert.equal(header.querySelector('.logout-button'), null, 'Log out waits inside the account menu')
  assert.equal(header.querySelector('.header-cta'), null)
  assert.equal(container.querySelector('.menu-button'), null)
  assert.equal(container.querySelector('a[href^="/sign-in"]'), null, 'no Log in or Get started anywhere')
  assert.ok(container.querySelector('.footer-links a[href="/passport"]'))
  assert.ok(container.querySelector('.footer-links a[href="/dashboard"]'))

  const avatar = header.querySelector('button[aria-label="Account menu"]')
  assert.equal(avatar.textContent, 'A')
  assert.equal(avatar.getAttribute('aria-expanded'), 'false')
  await click(avatar)
  assert.equal(avatar.getAttribute('aria-expanded'), 'true')
  const panel = container.querySelector('#account-menu-panel')
  assert.match(panel.textContent, /anna@example\.com/)
  const items = [...panel.querySelectorAll('a, button')].map(el => el.textContent.trim())
  assert.deepEqual(items, ['Account settings', 'Help and FAQ', 'Log out'])

  await click(panel.querySelector('.logout-button'))
  await settle()
  assert.ok(requests.includes('/auth/logout'))
  assert.equal(router.state.location.pathname, '/')
  assert.equal(container.querySelector('#account-menu-panel'), null)
  assert.equal(container.querySelector('.nav-right .login-link')?.textContent, 'Log in')
})

test('the sign-in page logo links back home', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  await render('/sign-in')
  await settle()
  const logo = container.querySelector('.brand a')
  assert.equal(logo?.getAttribute('href'), '/')
  assert.equal(logo?.getAttribute('aria-label'), 'Taasheera home')
})

test('mobile menu opens with every nav link and closes on a link or Escape', async () => {
  await render('/')
  const button = container.querySelector('.menu-button')
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.equal(container.querySelector('#mobile-menu'), null)

  await click(button)
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  const labels = [...container.querySelectorAll('#mobile-menu a')].map(a => a.textContent.trim())
  assert.deepEqual(labels, ['How it works', 'Destinations', 'Visa checker', 'Privacy', 'FAQ', 'Log in', 'Get started'])

  await click(container.querySelector('#mobile-menu a[href="/#faq"]'))
  assert.equal(container.querySelector('#mobile-menu'), null)
  assert.ok(container.querySelector('#faq'), 'the FAQ is a section of the home page')

  await click(button)
  await act(async () => button.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  assert.equal(container.querySelector('#mobile-menu'), null)
})

test('homepage shows no pricing or payment content', async () => {
  await render('/')
  assert.doesNotMatch(container.textContent, /pric|payment|subscri|\$|€\d|EGP/i)
})

test('the old FAQ address opens the home page FAQ, every question in an accordion', async () => {
  await render('/faq')
  const items = container.querySelectorAll('details.faq-item')
  assert.equal(items.length, 10)
  for (const item of items) {
    assert.ok(item.querySelector('summary').textContent.trim())
    assert.equal(item.open, false)
  }
  assert.ok(container.querySelector('#faq'))
})

test('unknown routes show the 404 page inside the site layout', async () => {
  await render('/no/such/page')
  assert.equal(container.querySelector('h1').textContent, 'Page not found')
  assert.ok(container.querySelector('.navbar'))
  assert.equal(document.title, 'Page not found | Taasheera')
})

test('passport page asks signed-out travelers to sign in', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  await render('/passport')
  await settle()
  assert.match(container.querySelector('h1').textContent, /Upload and review your passport/)
  assert.equal(container.querySelector('.passport-page a[href="/sign-in"]')?.textContent, 'sign in')
  assert.equal(container.querySelector('input[type="file"]'), null)
})

test('a crashing page shows the 500 page instead of a blank screen', async (t) => {
  t.mock.method(console, 'error', () => {})
  await render('/crash')
  assert.equal(container.querySelector('h1').textContent, 'Something went wrong')
  assert.ok(container.querySelector('.navbar'), 'layout should survive a page crash')
  assert.ok([...container.querySelectorAll('button')].some(b => b.textContent === 'Reload page'))
})

test('failed API calls raise a toast; client errors and silent calls do not', async (t) => {
  await render('/')
  const toasts = () => document.body.querySelectorAll('[data-sonner-toast]')

  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(apiFetch('/auth/me'), { name: 'ApiError', status: null })
  await settle()
  assert.match(toasts()[0]?.textContent ?? '', /could not reach Taasheera/)

  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }))
  await assert.rejects(apiFetch('/auth/me'), { status: 503 })
  await settle()
  // One shared id, so repeated failures replace the toast instead of stacking.
  assert.equal(toasts().length, 1)
  assert.match(toasts()[0].textContent, /went wrong on our side/)

  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  assert.equal((await apiFetch('/auth/me')).status, 401)

  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.credentials, 'same-origin')
    return new Response(null, { status: 500 })
  })
  await assert.rejects(apiFetch('/auth/me', { silent: true }), { status: 500 })
})

test('signed-in travelers get the assistant on every page, with its earlier conversation', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === '/auth/refresh') return Response.json({ access_token: 'test-access-token' })
    if (url === '/auth/me') return Response.json({ id: 1, name: 'Anna', email: 'anna@example.com' })
    if (url === '/assistant/history') return Response.json([
      { role: 'user', content: 'Is my data private?' }, { role: 'assistant', content: 'Yes, only you can see it.' }])
    return new Response(null, { status: 204 })
  })
  await render('/faq')
  await settle()
  const launcher = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Ask the assistant'))
  assert.ok(launcher, 'the assistant button is on the FAQ page')
  await click(launcher)
  await settle()
  assert.match(container.querySelector('.assistant-panel').textContent, /Ta'asheera assistant.*Yes, only you can see it\./s)
})

test("on an application's page the assistant answers about that application", async (t) => {
  const id = 'b'.repeat(32)
  const asked = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === '/auth/refresh') return Response.json({ access_token: 'test-access-token' })
    if (url === '/auth/me') return Response.json({ id: 1, name: 'Anna', email: 'anna@example.com' })
    if (url === `/assistant/history?application_id=${id}`) return Response.json([])
    if (url === '/assistant/messages') {
      asked.push(JSON.parse(init.body))
      return Response.json({ reply: 'Two things are missing. See https://home-affairs.ec.europa.eu/policies/schengen . Upload them first.',
        used_passport: true, proposal: null })
    }
    return new Response(null, { status: 404 })
  })
  await render(`/dashboard/${id}`)
  await settle()
  const launcher = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Ask the assistant'))
  await click(launcher)
  await settle()
  const panel = container.querySelector('.assistant-panel')
  assert.match(panel.textContent, /Application assistant/)
  const suggestion = [...panel.querySelectorAll('button')].find(b => b.textContent === 'Is my application ready?')
  await click(suggestion)
  await settle()
  assert.deepEqual([asked[0].step, asked[0].application_id], ['application', id])
  const bubble = panel.querySelector('.bubble-assistant')
  assert.match(bubble.textContent, /missing\. See\. Upload them first\.Sources: European Commission/)
  assert.equal(bubble.querySelector('a').getAttribute('href'), 'https://home-affairs.ec.europa.eu/policies/schengen')
})

test('signed-out visitors get no assistant button', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  await render('/faq')
  await settle()
  assert.equal(container.querySelector('.assistant-launcher'), null)
})

const signedInFetch = async url => {
  if (url === '/auth/refresh') return Response.json({ access_token: 'test-access-token' })
  if (url === '/auth/me') return Response.json({ id: 1, name: 'Anna', email: 'anna@example.com' })
  if (url === '/auth/config') return Response.json({ google_client_id: '' })
  if (url === '/profile') return Response.json({})
  if (url === '/sessions') return Response.json([])
  if (url === '/assistant/history') return Response.json([])
  return new Response(null, { status: 204 })
}

test('a signed-in traveler who opens /sign-in is taken to their applications, not a welcome card', async (t) => {
  t.mock.method(globalThis, 'fetch', signedInFetch)
  window.history.replaceState(null, '', '/sign-in')
  await render('/sign-in')
  await settle()
  // The page itself moves on with location.replace (tests/signed-in-home.test.mjs checks where to).
  assert.match(container.textContent, /Taking you to your applications/)
  assert.doesNotMatch(container.textContent, /Welcome, Anna|Staff dashboard/)
  assert.equal(container.querySelector('.assistant-launcher'), null)
  window.history.replaceState(null, '', '/')
})

test('the account page sits in the site layout, with one header, one section panel and one assistant', async (t) => {
  t.mock.method(globalThis, 'fetch', signedInFetch)
  window.history.replaceState(null, '', '/account')
  await render('/account')
  await settle()
  assert.ok(container.querySelector('.navbar'), 'the site header')
  assert.equal(container.querySelector('.brand'), null, 'not the separate sign-in shell')
  assert.equal(container.querySelectorAll('.section-nav').length, 1)
  assert.equal(container.querySelectorAll('.assistant-launcher').length, 1)
  assert.equal(container.querySelector('.sign-in-page .assistant'), null, 'auth form styles must not affect the panel')
  assert.ok(container.querySelector('#main .account-page h1'))
  await click(container.querySelector('.assistant-launcher'))
  await settle()
  assert.ok(container.querySelector('.assistant-panel'))
  window.history.replaceState(null, '', '/')
})
