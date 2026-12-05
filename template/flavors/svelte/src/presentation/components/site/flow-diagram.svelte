<script module lang="ts">
  /** One step of a flow: a phase label, a title, an optional detail and an optional command. */
  export interface FlowStep {
    /** The phase, in mono capitals over the step. */
    label: string;
    /** The name of the step. */
    title: string;
    /** A short line under the title. */
    detail?: string;
    /** A command, in a mono pill under the step. */
    command?: string;
  }
</script>

<script lang="ts">
  /** Steps in a row from `md` up, stacked below it. */
  interface Props {
    /** The steps, in order. */
    steps: readonly FlowStep[];
  }

  const { steps }: Props = $props();
</script>

<ol
  class="grid grid-cols-1 gap-3 rounded-xl border border-border bg-bg-subtle p-4 md:auto-cols-fr md:grid-flow-col md:p-6"
>
  {#each steps as step, index (`${step.label}-${step.title}`)}
    <li class="relative flex flex-col items-center gap-2 text-center">
      <span class="font-mono text-[10px] tracking-[0.16em] text-brand uppercase">{step.label}</span>
      <div class="w-full rounded-lg border border-border-strong bg-surface-2 px-3 py-3">
        <div class="font-semibold text-fg-bright">{step.title}</div>
        {#if step.detail}
          <div class="text-xs text-fg-dim">{step.detail}</div>
        {/if}
      </div>
      {#if step.command}
        <code
          class="rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] text-fg-muted"
          >{step.command}</code
        >
      {/if}
      {#if index < steps.length - 1}
        <span
          aria-hidden="true"
          class="absolute top-1/2 -right-3 hidden h-px w-3 bg-border-strong md:block"
        ></span>
      {/if}
    </li>
  {/each}
</ol>
