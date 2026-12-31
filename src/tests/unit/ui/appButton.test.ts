// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { mount } from '@vue/test-utils'
import AppButton from '@/components/AppButton.vue'

const spinner = '[data-testid="button-spinner"]'

/** An action that finishes only when the test says so. */
function slowAction() {
  let finish = () => {}
  const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
  return { run, finish: () => finish() }
}

describe('SPEC §2 Buttons: a press that takes a moment shows a spinner', () => {
  afterEach(() => vi.useRealTimers())

  it('spins only once the action has run a moment, and stops when it ends', async () => {
    vi.useFakeTimers()
    const action = slowAction()
    const wrapper = mount(AppButton, { props: { onClick: action.run }, slots: { default: () => h('span', 'Save') } })
    await wrapper.trigger('click')
    await vi.advanceTimersByTimeAsync(100)
    expect(wrapper.find(spinner).exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(400)
    expect(wrapper.find(spinner).exists()).toBe(true)
    expect(wrapper.attributes('aria-busy')).toBe('true')
    action.finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.find(spinner).exists()).toBe(false)
  })

  it('a second press while the first is still going does nothing', async () => {
    const action = slowAction()
    const wrapper = mount(AppButton, { props: { onClick: action.run } })
    await wrapper.trigger('click')
    await wrapper.trigger('click')
    expect(action.run).toHaveBeenCalledTimes(1)
  })

  it('no spinner behind a window the press opened (waiting on me, not working)', async () => {
    vi.useFakeTimers()
    const dialog = document.body.appendChild(document.createElement('dialog'))
    dialog.setAttribute('open', '')
    const action = slowAction()
    const wrapper = mount(AppButton, { props: { onClick: action.run }, attachTo: document.body })
    await wrapper.trigger('click')
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.find(spinner).exists()).toBe(false)
    dialog.remove()
    wrapper.unmount()
  })
})

describe('SPEC §2 Buttons: the spinner covers the button pressed', () => {
  it('every kind, bare included, anchors its spinner; a button its caller positions keeps that position', () => {
    expect(mount(AppButton, { props: { kind: 'bare' } }).classes()).toContain('relative')
    const closeX = mount(AppButton, { props: { kind: 'icon' }, attrs: { class: 'absolute top-2 right-2' } })
    expect(closeX.classes()).toContain('absolute')
    expect(closeX.classes()).not.toContain('relative')
  })
})
