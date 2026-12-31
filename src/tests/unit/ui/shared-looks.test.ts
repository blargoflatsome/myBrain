import { Linter } from 'eslint'
import { describe, expect, it } from 'vitest'
import * as parser from 'vue-eslint-parser'
import { safeAreaToken, sharedLook } from '../../../../build/shared-looks'

/** The names of the problems lint finds in this template (and script). */
function problems(template: string, script = '') {
  const config: Linter.Config = {
    files: ['**/*.vue'],
    languageOptions: { parser },
    plugins: { mentok: { rules: { 'shared-look': sharedLook, 'safe-area-token': safeAreaToken } } },
    rules: { 'mentok/shared-look': 'error', 'mentok/safe-area-token': 'error' },
  }
  return new Linter().verify(`<template>\n${template}\n</template>\n<script setup>\n${script}\n</script>`, [config], 'Screen.vue').map((p) => p.messageId ?? p.message)
}

describe('SPEC §2 Every window, button and field is one: screens can\'t restyle them', () => {
  it.each([
    ['a window drawing its own box', '<AppDialog class="m-auto max-h-[92dvh] w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-line bg-bg p-5" />', 'window'],
    ['a window only widened', '<EditorDialog class="w-full" />', 'window'],
    ['a kind given another size', '<AppButton kind="primary" class="mt-2 min-h-14" />', 'look'],
    ['a look only on wider screens', '<AppButton kind="small" class="md:rounded-full" />', 'look'],
    ['an icon turned', '<AppIcon name="plus" class="rotate-45" />', 'look'],
    ['a field with its own border', '<TextInput class="border-accent" />', 'look'],
    ['a bare button that is a box', '<AppButton kind="bare" class="flex rounded-xl border border-line" />', 'bare'],
    ['a bare button filled when chosen', '<AppButton kind="bare" :class="on ? \'bg-accent\' : \'\'" />', 'bare'],
    ['a raw safe area', '<div class="pb-[env(safe-area-inset-bottom)]" />', 'raw'],
  ])('refuses %s', (_, template, problem) => {
    expect(problems(template)).toEqual([problem])
  })

  it.each([
    ['a list', '[\'mt-2\', big]', 'const big = \'text-lg\''],
    ['an object', '{ \'text-lg\': on }', ''],
    ['a function', 'look(on)', 'const look = (on) => on ? \'mt-2\' : \'text-lg\''],
    ['a computed', 'look', 'const look = computed(() => `mt-2 ${on ? \'text-lg\' : \'\'}`)'],
    ['a shared look', 'chip', 'import { chip } from \'@/ui/styles\''],
  ])('reads :class through %s', (_, expression, script) => {
    expect(problems(`<AppButton kind="small" :class="${expression}" />`, script)).toEqual(['look'])
  })

  it.each([
    ['placement', '<AppButton kind="small" class="absolute top-2 -mt-1 w-full flex-1 self-start md:hidden" />'],
    ['an icon\'s colour', '<AppIcon name="star" class="mr-1 text-star" />'],
    ['a row that lights up', '<AppButton kind="bare" class="flex w-full gap-2 p-3 text-left hover:bg-bg" />'],
    ['a page\'s own card', '<section class="rounded-2xl border border-line bg-surface p-5" />'],
  ])('allows %s', (_, template) => {
    expect(problems(template)).toEqual([])
  })
})
