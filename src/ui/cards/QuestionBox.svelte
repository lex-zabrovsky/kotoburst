<script lang="ts">
  import type { Question } from '../../core/content';
  import { checkLessonAnswer } from '../../core/lesson';

  /** A typed question with a pending → ✓ mark. No scoring: wrong answers show the hint and can be retried. */
  let { id, question, solved, oncorrect }: {
    id: string;
    question: Question;
    solved: boolean;
    oncorrect: () => void;
  } = $props();

  let input = $state('');
  let answered = $state(false);
  let wrong = $state(false);
  const done = $derived(solved || answered);

  function submit() {
    if (!input.trim()) return;
    if (checkLessonAnswer(question, input)) {
      wrong = false;
      answered = true;
      if (!solved) oncorrect();
    } else {
      wrong = true;
    }
  }

  function onKey(e: KeyboardEvent) {
    // Enter while an IME is composing confirms the conversion; it must not submit.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  }
</script>

<div class="qbox">
  <p class="prompt" id={`q-${id}`}>{question.prompt}</p>
  <div class="row">
    <input
      bind:value={input} onkeydown={onKey} data-testid={`question-input-${id}`} aria-labelledby={`q-${id}`}
      type="text" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Answer in hiragana"
    />
    <button class="btn" data-testid={`question-check-${id}`} onclick={submit}>Check</button>
    <span class="mark" class:ok={done} data-testid={`question-mark-${id}`} data-state={done ? 'solved' : 'pending'}
      role="img" aria-label={answered ? 'answered correctly' : solved ? 'topic reviewed' : 'not answered yet'}>{done ? '✓' : '○'}</span>
  </div>
  <div role="status" aria-live="polite">
    {#if wrong}
      <p class="hint" data-testid={`question-hint-${id}`}>
        {question.hint ?? ''} Answer: <b>{question.answers[0]}</b>.{done ? '' : ' Try again, no penalty.'}
      </p>
    {/if}
  </div>
</div>

<style>
  .prompt { margin: 0 0 8px; }
  input { flex: 1; min-width: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; font-size: 1.1rem; }
  .mark { font-size: 1.4rem; color: var(--dim); min-width: 1.4em; text-align: center; }
  .mark.ok { color: var(--ok); }
  .hint { margin: 8px 0 0; color: var(--mut); font-size: .9rem; }
  .hint b { color: var(--acc); font-family: var(--serif); }
</style>
