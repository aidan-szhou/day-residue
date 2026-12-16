const $ = (id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing from index.html`);
  return el;
};

/** In-game text: whispered thoughts and small control prompts. */
export class UI {
  private readonly hudEl = $('hud');
  private readonly whisperEl = $('whisper');
  private readonly promptEl = $('prompt');
  private readonly objectiveEl = $('objective');
  private whisperT = 0;
  private promptText: string | null = null;

  hud(visible: boolean) {
    this.hudEl.hidden = !visible;
  }

  whisper(text: string, seconds = 4) {
    this.whisperEl.textContent = text;
    this.whisperEl.classList.add('show');
    this.whisperT = seconds;
  }

  prompt(text: string | null) {
    if (text === this.promptText) return;
    this.promptText = text;
    if (text) this.promptEl.textContent = text;
    this.promptEl.classList.toggle('show', !!text);
  }

  /** The current task, shown quietly above the prompt until it changes. */
  objective(text: string | null) {
    if (text) this.objectiveEl.textContent = text;
    this.objectiveEl.classList.toggle('show', !!text);
  }

  update(dt: number) {
    if (this.whisperT > 0) {
      this.whisperT -= dt;
      if (this.whisperT <= 0) this.whisperEl.classList.remove('show');
    }
  }
}
