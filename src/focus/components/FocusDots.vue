<template>
  <!-- SPEC §5 Focus timer, the quiet room: a warm glowing dot that gently drifts for each other person focusing now;
       no count, no names. It brightens when their part ends and, in the app, glows in a colour for what they finished.
       The outer span drifts and the inner one swells, so the two movements never cancel each other. -->
  <span
    v-for="dot in dots"
    :key="dot.id"
    class="focus-dot"
    :style="{ left: `${dotPlace(dot.id).x}%`, top: `${dotPlace(dot.id).y}%`, animationDelay: `${dotPlace(dot.id).x % 3}s` }"
    data-testid="focus-dot"
  >
    <span
      class="focus-dot-light"
      :class="{ 'focus-dot-bright': lit(dot), 'focus-dot-swell': lit(dot) }"
      :style="playing?.[dot.id] ? { '--dot-rgb': KIND_RGB[playing[dot.id]] } : undefined"
      data-testid="focus-dot-light"
    />
  </span>
</template>

<script setup lang="ts">
// The quiet room's dots, shared by the app's Focus timer and the TV's (SPEC §5, §9), so both look the same. Plain CSS,
// no Tailwind, so the TV (Chrome 63) can use it: rgba() with commas, transform rather than translate/scale.
import { dotPlace, glowing, type DotKind, type RoomDot } from '@/focus/room'
import { KIND_RGB } from '@/focus/dotGlow'

const props = defineProps<{
  dots: readonly RoomDot[]
  now: number
  /** The colour each dot shows right now, by dot id (the app only; the TV never colours dots). */
  playing?: Readonly<Record<string, DotKind>>
}>()

const lit = (dot: RoomDot) => glowing(dot, props.now) || !!props.playing?.[dot.id]
</script>

<style scoped>
/* px, not rem: the TV's root text is 28 px, and the dot (and its px glow) is about 16 px on both screens (SPEC §5). The
   fades below aren't movement, so they stay with reduce motion on. */
.focus-dot {
  position: absolute;
  width: 16px;
  height: 16px;
  margin: -8px 0 0 -8px;
}
.focus-dot-light {
  --dot-rgb: 246, 217, 143;
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background-color: rgb(var(--dot-rgb));
  opacity: 0.6;
  box-shadow: 0 0 14px 4px rgba(var(--dot-rgb), 0.3);
  transition: opacity 1s, box-shadow 1s, background-color 1s;
}
.focus-dot-bright {
  opacity: 1;
  box-shadow: 0 0 28px 12px rgba(var(--dot-rgb), 0.6);
}

/* Movement only without reduce motion: each dot drifts a few pixels and twinkles slowly, and with Celebrations on
   Full it swells once as it brightens (Gentle and Off only glow; SPEC §5 Celebrations). The TV sets no Celebrations
   level, so its dots never swell. */
@media (prefers-reduced-motion: no-preference) {
  .focus-dot {
    animation: focus-dot-drift 7s ease-in-out infinite;
  }
  [data-celebrate='full'] .focus-dot-swell {
    animation: focus-dot-swell 1.6s ease-out;
  }
}
@keyframes focus-dot-drift {
  0%,
  100% {
    transform: none;
  }
  50% {
    transform: translate(6px, -8px) scale(1.25);
  }
}
@keyframes focus-dot-swell {
  from {
    transform: scale(2.2);
  }
  to {
    transform: none;
  }
}
</style>
