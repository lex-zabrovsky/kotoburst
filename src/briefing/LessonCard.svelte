<script lang="ts">
  import { session } from '../app/session.svelte';
  import type { LessonSection } from '../core/content';
  import QuestionBox from '../ui/cards/QuestionBox.svelte';
  import TopicCard from '../ui/cards/TopicCard.svelte';
  import Blocks from './Blocks.svelte';

  /** Adapts one lesson section to the generic TopicCard. */
  let { activityId, section }: { activityId: string; section: LessonSection } = $props();

  const reviewed = $derived(session.isLessonDone(activityId, section.id));
</script>

{#snippet explainer()}<Blocks blocks={section.explainer} />{/snippet}
{#snippet example()}<Blocks blocks={section.examples} />{/snippet}
{#snippet question()}
  {#if section.question}
    <QuestionBox
      id={section.id} question={section.question} solved={reviewed}
      oncorrect={() => session.markLesson(activityId, section.id)}
    />
  {/if}
{/snippet}

<TopicCard
  id={section.id} title={section.title} {reviewed}
  onreview={() => session.markLesson(activityId, section.id)}
  {explainer} {example} question={section.question ? question : undefined}
/>
