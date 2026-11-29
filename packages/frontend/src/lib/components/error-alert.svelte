<script lang="ts">
  import { Alert, AlertDescription, AlertTitle } from '#lib/components/ui/alert/index.js';
  import { Button } from '#lib/components/ui/button/index.js';

  let {
    title = 'Something went wrong',
    message,
    onRetry,
  }: {
    title?: string;
    message: string;
    onRetry?: () => void;
  } = $props();
</script>

<Alert variant="destructive" class="border-destructive/30 bg-destructive-subtle">
  <AlertTitle>{title}</AlertTitle>
  <AlertDescription>{message}</AlertDescription>
  {#if onRetry}
    <div class="mt-2">
      <Button variant="outline" size="sm" class="h-11 sm:h-8" onclick={onRetry}>Retry</Button>
    </div>
  {/if}
</Alert>
