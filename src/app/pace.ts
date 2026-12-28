/**
 * Keeps things moving smoothly: when frames come too slowly, fewer pixels are drawn, and more again as soon as there is room.
 * What it learns about a scene it remembers until the next one, so the picture does not go back and forth.
 */
export class Pace {
  share = 1; // of the full resolution, along one side
  private took = 0; // ms a frame takes, evened out
  private frames = 0; // since the picture last changed: the first ones are slow for reasons of their own
  private most = 1; // a share above this was too much
  private good = 0; // the last share that was quick enough
  private before = 0; // how long frames took at `from`, before pixels were taken away
  private from = 1;
  private helpless = false; // fewer pixels do not help: something else holds it up, such as a phone saving its battery
  private stuck = 0;

  /** Other letters, or another window: what was learnt no longer holds. */
  fresh() { this.frames = this.took = this.before = this.stuck = this.good = 0; this.most = 1; this.helpless = false; }
  /** Another size, the same scene. */
  again() { this.frames = this.took = 0; }

  /** One more frame, `dt` ms after the last. True when `share` changed. */
  step(dt: number, least: number): boolean {
    if (dt > 250 && ++this.stuck < 4) return false; // a hitch, or the window was away
    if (dt <= 250) this.stuck = 0;
    if (++this.frames < 12) return false;
    this.took = this.took ? this.took + (Math.min(dt, 250) - this.took) * 0.1 : dt;
    if (this.frames < 40 && this.took < 60) return false;
    if (this.frames === 1500) this.most = 1; // half a minute later there may be room again
    const { share, took } = this;
    let to = share;
    if (took > SLOW && !this.helpless) {
      if (share > least) {
        if (!this.before) { this.before = took; this.from = share; }
        this.most = this.good && this.good < share ? this.good : share * 0.95;
        to = this.most === this.good ? this.good : Math.max(least, share * Math.min(0.88, Math.max(0.6, Math.sqrt(GOOD / took))));
      } else if (this.before && took > this.before * 0.92) { this.helpless = true; to = this.from; } // it gained nothing: give the pixels back
    } else if (took < QUICK && share < 1) { this.good = share; to = this.most === 1 && share > 0.85 ? 1 : Math.min(this.most, share * 1.15); }
    if (Math.abs(to - share) < 0.02) return false;
    this.share = to;
    if (to > share) this.before = 0;
    this.again();
    return true;
  }
}
const SLOW = 21, QUICK = 18, GOOD = 15; // ms: under 48 frames a second is slow, 60 is the aim
