import { decorationFrame } from "./faces.js";

// One lightweight rotation clock per visible decoration, never per SVG frame.
// Rendering only replaces the hero: polling must not reset animations or form DOM.
export class DecorationController {
  constructor(host, render, environment = {}) {
    this.host = host;
    this.render = render;
    this.env = {
      document: globalThis.document,
      matchMedia: query => globalThis.window?.matchMedia?.(query),
      Observer: globalThis.IntersectionObserver,
      setInterval: (callback, delay) => globalThis.setInterval(callback, delay),
      clearInterval: identifier => globalThis.clearInterval(identifier),
      ...environment,
    };
    this.connected = false;
    this.step = 0;
    this.timer = null;
    this._changed = () => {
      this.reduced = !!this.media?.matches;
      this._sync();
    };
  }

  update(config, seed, day) {
    const signature = JSON.stringify([config, seed, day]);
    if (signature === this.signature) return;
    this._stop();
    this.signature = signature;
    this.config = config;
    this.seed = seed;
    this.day = day;
    this.step = 0;
    this._paint();
    this._sync();
  }

  invalidate() {
    this._stop();
    this.container?.setAttribute("data-motion", "paused");
    this.container = null;
    this.signature = null;
    this.step = 0;
  }

  connect() {
    if (this.connected) return;
    this.connected = true;
    this.media = this.env.matchMedia("(prefers-reduced-motion: reduce)");
    this.reduced = !!this.media?.matches;
    this.media?.addEventListener?.("change", this._changed);
    this.env.document?.addEventListener?.("visibilitychange", this._changed);
    this.visible = !this.env.Observer;
    if (this.env.Observer) {
      this.observer = new this.env.Observer(entries => {
        const entry = entries.find(item => item.target === this.host);
        if (!entry) return;
        this.visible = entry.isIntersecting;
        this._sync();
      });
      this.observer.observe(this.host);
    }
    this._sync();
  }

  disconnect() {
    this.connected = false;
    this.observer?.disconnect();
    this.observer = null;
    this.media?.removeEventListener?.("change", this._changed);
    this.env.document?.removeEventListener?.("visibilitychange", this._changed);
    this._sync();
  }

  _paint() {
    this.container = this.render(decorationFrame(this.config, this.seed, this.day, this.step));
    this._motionState();
  }

  _running() {
    return this.connected && this.visible && !this.env.document?.hidden && !this.reduced;
  }

  _motionState() {
    this.container?.setAttribute("data-motion", this._running() ? "running" : "paused");
  }

  _sync() {
    this._motionState();
    const rotatesFace = this.config?.show_face !== false && this.config?.rotate_expressions !== false;
    const rotatesJoke = this.config?.show_joke !== false && this.config?.rotate_jokes !== false
      && this.config?.joke === undefined && this.config?.joke_index === undefined;
    if (!this.config || !this._running() || (!rotatesFace && !rotatesJoke)) {
      this._stop();
      return;
    }
    if (this.timer !== null) return;
    this.timer = this.env.setInterval(() => {
      if (!this._running()) { this._sync(); return; }
      this.step++;
      this._paint();
    }, (this.config.rotation_interval ?? 8) * 1000);
  }

  _stop() {
    if (this.timer !== null) this.env.clearInterval(this.timer);
    this.timer = null;
  }
}
