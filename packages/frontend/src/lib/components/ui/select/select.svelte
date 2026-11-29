<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '#lib/utils.js';

  let {
    ref = $bindable(null),
    value = $bindable(),
    class: className,
    'data-slot': dataSlot = 'select',
    children,
    ...restProps
  }: WithElementRef<HTMLSelectAttributes> & { children?: Snippet } = $props();
</script>

<select
  bind:this={ref}
  data-slot={dataSlot}
  class={cn(
    'border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 disabled:bg-input/50 h-11 w-full min-w-0 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors focus-visible:ring-3 aria-invalid:ring-3 outline-none disabled:cursor-not-allowed disabled:opacity-50 md:h-9 md:text-sm',
    className,
  )}
  bind:value
  {...restProps}
>
  {@render children?.()}
</select>
