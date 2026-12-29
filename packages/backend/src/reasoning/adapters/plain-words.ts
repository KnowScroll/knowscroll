import type { ModelPort } from '../application/ports.js';

/** What is asked, exactly as the model gets it. */
export interface PlainQuestion {
  readonly system: string;
  readonly user: string;
}

/**
 * A `ModelPort` for one question whose answer is plain words. The harness frames every request for a JSON object and keeps only a JSON
 * object, but the model that looks at pictures loses its brackets when it has to write one, and a drawing is a program. So the question goes
 * out as it stands, without the harness's frame, and the reply comes back wrapped as `{"text": …}`.
 *
 * The frame is also what tells a model that research is not an instruction. So a question may go without it only when it holds nobody else's
 * words, or when its own rules say that they are data and its answer can do no harm: a program runs in a closed browser, and only its marks
 * are kept.
 */
export function askingInPlainWords(inner: ModelPort, question: PlainQuestion): ModelPort {
  return {
    provider: inner.provider,
    model: inner.model,
    encode: (request) => inner.encode({ ...request, system: question.system, user: question.user }),
    observeQuota: (signal) => inner.observeQuota(signal),
    async send(body, signal) {
      const reply = await inner.send(body, signal);
      const { answer } = reply;
      return answer.kind === 'text'
        ? { ...reply, answer: { ...answer, text: JSON.stringify({ text: answer.text }) } }
        : reply;
    },
  };
}
